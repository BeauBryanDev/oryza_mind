from __future__ import annotations

import logging

from bson import ObjectId
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import get_settings
from app.core.exceptions import AccountLockedError, NotAuthenticatedError, OryzaError
from app.core.security import (
    FARMER_AUDIENCE,
    FARMER_REFRESH_AUDIENCE,
    create_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.repositories._base import utcnow
from app.db.repositories.farmers import FarmerRepository
from app.models.farmer import Farmer, FarmerSignup

# Farmer sign-up, login with lockout, and refresh .

logger = logging.getLogger(__name__)

WRONG_CREDENTIALS = "Wrong phone number or password."


class ConsentOutdatedError(OryzaError):
    """The consent you accepted is not the current policy. Review it and accept again."""

    status_code = 422
    code = "consent_outdated"


def _access(farmer_id: ObjectId) -> tuple[str, int]:
    
    settings = get_settings()
    return create_token(str(farmer_id), 
                        FARMER_AUDIENCE, 
                        settings.farmer_jwt_secret or "",
                        settings.farmer_access_minutes)


def _refresh(farmer_id: ObjectId, token_version: int) -> str:
    
    settings = get_settings()
    token, _ = create_token(str(farmer_id), 
                            FARMER_REFRESH_AUDIENCE, 
                            settings.farmer_jwt_secret or "",
                            settings.farmer_refresh_days * 24 * 60, 
                            extra={"tv": token_version})
    return token


class FarmerAuth:

    def __init__(self, db: AsyncDatabase):
        self.farmers = FarmerRepository(db)

    async def signup(self, body: FarmerSignup) -> tuple[Farmer, str, int, str]:
        
        if body.consent.policy_version != get_settings().consent_policy_version:
            raise ConsentOutdatedError()
        
        farmer = await self.farmers.create(body, hash_password(body.password))
        access, expires_in = _access(ObjectId(farmer.id))
        
        return farmer, access, expires_in, _refresh(ObjectId(farmer.id), 0)


    async def login(self, 
                    phone: str, 
                    password: str
                    ) -> tuple[Farmer, str, int, str]:
        
        settings = get_settings()
        doc = await self.farmers.get_credentials(phone=phone)
        active = doc is not None and doc.get("status") == "active"

        if active and doc.get("locked_until") and doc["locked_until"] > utcnow():
            raise AccountLockedError()
        # verify_password runs on a miss too, so timing does not reveal accounts.
        if not verify_password(doc["password_hash"] if active else None, password):
            if active:
                locked = await self.farmers.record_failed_login(
                    doc["_id"], settings.farmer_max_failed_logins, 
                    settings.farmer_lock_minutes
                )
                if locked:
                    logger.warning("farmer %s locked after repeated failures", doc["_id"])
                    raise AccountLockedError()
            raise NotAuthenticatedError(WRONG_CREDENTIALS)

        await self.farmers.record_login(doc["_id"])
        access, expires_in = _access(doc["_id"])
        farmer = await self.farmers.get(doc["_id"])
        
        return farmer, access, expires_in, _refresh(doc["_id"], doc.get("token_version", 0))


    async def refresh(self, refresh_token: str | None) -> tuple[Farmer, str, int, str]:
        """Rotates the refresh token. A logout or password change revokes all of them."""
        try:
            claims = decode_token(refresh_token or "", FARMER_REFRESH_AUDIENCE,
                                  get_settings().farmer_jwt_secret or "")
            farmer_id = ObjectId(claims["sub"])
            
        except Exception:
            raise NotAuthenticatedError()
        
        doc = await self.farmers.get_credentials(farmer_id=farmer_id)
        
        if doc is None or doc.get("status") != "active" or claims.get("tv") != doc.get("token_version", 0):
            raise NotAuthenticatedError()
        
        access, expires_in = _access(farmer_id)
        
        return await self.farmers.get(farmer_id), access, expires_in, _refresh(farmer_id, doc.get("token_version", 0))


    async def logout(self, farmer_id: ObjectId) -> None:
        await self.farmers.revoke_sessions(farmer_id)


    async def change_password(self, 
                              farmer_id: ObjectId, 
                              current: str, 
                              new: str
                              ) -> None:
        
        doc = await self.farmers.get_credentials(farmer_id=farmer_id)
        if doc is None or not verify_password(doc["password_hash"], current):
            raise NotAuthenticatedError("The current password is wrong.")
        
        await self.farmers.set_password(farmer_id, hash_password(new))
