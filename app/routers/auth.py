from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Cookie, Response

from app.core.config import get_settings
from app.models.farmer import Farmer, FarmerProfileUpdate, FarmerSignup
from app.db.repositories.farmers import FarmerRepository
from app.routers.deps import Db, FarmerId
from app.schemas.auth import FarmerLoginRequest, FarmerSession, PasswordChange
from app.services.farmer_auth import FarmerAuth
"""Farmer accounts. Phone + password; the refresh token lives in an HttpOnly cookie."""

REFRESH_COOKIE = "oryza_refresh"
COOKIE_PATH = "/auth"

router = APIRouter(tags=["farmer-auth"])


def _set_refresh(response: Response, token: str) -> None:
    settings = get_settings()
    response.set_cookie(
        REFRESH_COOKIE, token,
        max_age=settings.farmer_refresh_days * 24 * 3600,
        httponly=True, secure=settings.refresh_cookie_secure, 
        samesite="lax", 
        path=COOKIE_PATH,
    )


def _clear_refresh(response: Response) -> None:
    response.delete_cookie(REFRESH_COOKIE, path=COOKIE_PATH)


def _session(response: Response, 
             farmer: Farmer, 
             access: str,
             expires_in: int, refresh: str
             ) -> FarmerSession:
    _set_refresh(response, refresh)
    return FarmerSession(access_token=access, expires_in=expires_in, farmer=farmer)


@router.post("/auth/signup", response_model=FarmerSession, status_code=201)
async def signup(body: FarmerSignup,
                 response: Response,
                 db: Db
                 ) -> FarmerSession:
    return _session(response, *await FarmerAuth(db).signup(body))


@router.post("/auth/login", response_model=FarmerSession)
async def login(body: FarmerLoginRequest, 
                response: Response, 
                db: Db
                ) -> FarmerSession:
    return _session(response, *await FarmerAuth(db).login(body.phone, body.password))


@router.post("/auth/refresh", response_model=FarmerSession)
async def refresh(response: Response, 
                  db: Db,
                  oryza_refresh: Annotated[str | None, Cookie()] = None
                  ) -> FarmerSession:
    return _session(response, *await FarmerAuth(db).refresh(oryza_refresh))


@router.post("/auth/logout", status_code=204)
async def logout(db: Db, farmer_id: FarmerId) -> Response:
    await FarmerAuth(db).logout(farmer_id)
    response = Response(status_code=204)
    _clear_refresh(response)
    return response


@router.post("/auth/password", status_code=204)
async def change_password(body: PasswordChange, 
                          db: Db, 
                          farmer_id: FarmerId
                          ) -> Response:
    await FarmerAuth(db).change_password(farmer_id, body.current_password, body.new_password)
    response = Response(status_code=204)
    _clear_refresh(response)
    return response


@router.get("/me", response_model=Farmer)
async def me(db: Db, farmer_id: FarmerId) -> Farmer:
    return await FarmerRepository(db).get(farmer_id)


@router.patch("/me", response_model=Farmer)
async def update_me(body: FarmerProfileUpdate, 
                    db: Db, 
                    farmer_id: FarmerId
                    ) -> Farmer:
    return await FarmerRepository(db).update_profile(farmer_id, body)


@router.delete("/me", status_code=204)
async def delete_me(db: Db, 
                    farmer_id: FarmerId
                    ) -> Response:
    # Ley 1581: the account and everything it owns, now.
    await FarmerRepository(db).delete(farmer_id)
    response = Response(status_code=204)
    _clear_refresh(response)
    return response
