from __future__ import annotations

from typing import Annotated

import jwt
from bson import ObjectId
from fastapi import Depends, Header
from pymongo.asynchronous.database import AsyncDatabase

from app.core.config import get_settings
from app.core.exceptions import DatabaseUnavailableError, NotAuthenticatedError
from app.core.security import ADMIN_AUDIENCE, FARMER_AUDIENCE, decode_token
from app.db.client import get_db
from app.db.repositories.admin import AdminUserRepository
from app.db.repositories.collaborators import CollaboratorRepository
from app.db.repositories.conversations import ConversationRepository
from app.db.repositories.cycles import CycleRepository
from app.db.repositories.diagnoses import DiagnosisRepository
from app.db.repositories.farmers import FarmerRepository
from app.db.repositories.follow_ups import FollowUpRepository
from app.db.repositories.plots import PlotRepository
"""Request dependencies for the v3 routes: database, tokens, owner-bound repositories."""


def mongo_db() -> AsyncDatabase:
    db = get_db()
    if db is None:
        raise DatabaseUnavailableError()
    return db


Db = Annotated[AsyncDatabase, Depends(mongo_db)]


def _bearer(authorization: str | None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise NotAuthenticatedError()
    return token


def _subject(token: str, 
             audience: str, 
             secret: str | None
             ) -> ObjectId:
    try:
        return ObjectId(decode_token(token, audience, secret or "")["sub"])
    except Exception:
        raise NotAuthenticatedError()


async def require_admin(db: Db, 
                        authorization: Annotated[str | None, Header()] = None
                        ) -> dict:
    
    admin_id = _subject(_bearer(authorization), ADMIN_AUDIENCE, get_settings().admin_jwt_secret)
    admin = await AdminUserRepository(db).get(admin_id)
    if admin is None:
        raise NotAuthenticatedError()
    
    return admin


async def require_farmer(db: Db, 
                         authorization: Annotated[str | None, Header()] = None
                         ) -> ObjectId:
    """The farmer id from the token. It is the only source of ownership (§6.2)."""
    farmer_id = _subject(_bearer(authorization), 
                         FARMER_AUDIENCE, 
                         get_settings().farmer_jwt_secret)
    # A deleted or deleting account stops working at once, not at token expiry.
    doc = await FarmerRepository(db).get_credentials(farmer_id=farmer_id)
    if doc is None or doc.get("status") != "active":
        raise NotAuthenticatedError()
    
    return farmer_id


Admin = Annotated[dict, Depends(require_admin)]
FarmerId = Annotated[ObjectId, Depends(require_farmer)]


def plots_repo(db: Db, farmer_id: FarmerId) -> PlotRepository:
    return PlotRepository(db, farmer_id)


def collaborators_repo(db: Db, farmer_id: FarmerId) -> CollaboratorRepository:
    return CollaboratorRepository(db, farmer_id)


def cycles_repo(db: Db, farmer_id: FarmerId) -> CycleRepository:
    return CycleRepository(db, farmer_id)


Plots = Annotated[PlotRepository, Depends(plots_repo)]
Collaborators = Annotated[CollaboratorRepository, Depends(collaborators_repo)]
Cycles = Annotated[CycleRepository, Depends(cycles_repo)]


def optional_farmer(authorization: Annotated[str | None, Header()] = None) -> ObjectId | None:
    """
    For /analyze and /spike. No header is the anonymous public path, exactly
    as before. A header that is present must be valid: a client that thinks
    it is logged in should refresh rather than lose the record silently.

    JWT only, no database: a Mongo outage can never fail a vision request.
    """
    settings = get_settings()
    if authorization is None or not settings.mongo_uri:
        return None
    return _subject(_bearer(authorization),
                    FARMER_AUDIENCE, 
                    settings.farmer_jwt_secret)


OptionalFarmerId = Annotated[ObjectId | None, Depends(optional_farmer)]


def diagnoses_repo(db: Db, farmer_id: FarmerId) -> DiagnosisRepository:
    return DiagnosisRepository(db, farmer_id)


Diagnoses = Annotated[DiagnosisRepository, Depends(diagnoses_repo)]


def follow_ups_repo(db: Db, farmer_id: FarmerId) -> FollowUpRepository:
    return FollowUpRepository(db, farmer_id)


FollowUps = Annotated[FollowUpRepository, Depends(follow_ups_repo)]


def conversations_repo(db: Db, farmer_id: FarmerId) -> ConversationRepository:
    return ConversationRepository(db, farmer_id)


Conversations = Annotated[ConversationRepository, Depends(conversations_repo)]
