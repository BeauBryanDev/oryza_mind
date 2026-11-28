from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.core.config import get_settings
from app.core.exceptions import InvalidDatasetError, NotAuthenticatedError, NotFoundError
from app.core.security import ADMIN_AUDIENCE, create_token, verify_password
from app.db import content_store
from app.db.repositories._base import from_doc
from app.db.repositories.admin import AdminUserRepository, DatasetRepository, ProductRepository
from app.routers.deps import Admin, Db
from app.schemas.admin import (
    AdminLoginRequest,
    DatasetDetail,
    DatasetSummary,
    DatasetWrite,
    DatasetWriteResult,
    ProductOut,
    ProductWrite,
    TokenResponse,
)
from app.services.content_validation import DatasetInvalid, validate_dataset
"""Admin content store (Mongo_Schema.md §5). Mounted only when MONGO_URI is set."""

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/login", response_model=TokenResponse)
async def login(body: AdminLoginRequest, db: Db) -> TokenResponse:
    settings = get_settings()
    admins = AdminUserRepository(db)
    admin = await admins.get_credentials(body.username)
    
    if not verify_password(admin["password_hash"] if admin else None, body.password):
        logger.warning("admin login failed for %r", body.username)
        raise NotAuthenticatedError("Wrong username or password.")
    await admins.record_login(admin["_id"])
    
    token, expires_in = create_token(
        str(admin["_id"]), 
        ADMIN_AUDIENCE, 
        settings.admin_jwt_secret or "", 
        settings.admin_token_minutes
    )
    
    return TokenResponse(access_token=token, expires_in=expires_in)


@router.get("/datasets", response_model=list[DatasetSummary])
async def list_datasets(db: Db, _: Admin) -> list[dict]:
    return [from_doc(doc) for doc in await DatasetRepository(db).list()]


@router.get("/datasets/{dataset_id}", response_model=DatasetDetail)
async def get_dataset(dataset_id: str, db: Db, _: Admin) -> dict:
    return from_doc(await DatasetRepository(db).get(dataset_id))


@router.put("/datasets/{dataset_id}", response_model=DatasetWriteResult)
async def put_dataset(
    dataset_id: str,
    body: DatasetWrite,
    db: Db,
    admin: Admin,
    validate_only: Annotated[bool, Query(alias="validateOnly")] = False,
) -> DatasetWriteResult:
    if dataset_id not in content_store.DATASET_IDS:
        raise NotFoundError()
    try:
        report = validate_dataset(dataset_id, body.payload)
    except DatasetInvalid as exc:
        raise InvalidDatasetError(str(exc))
    
    if validate_only:
        return DatasetWriteResult(id=dataset_id, version=body.version,
                                  written=False, report=report)

    version = await DatasetRepository(db).write(
        dataset_id,
        body.payload, 
        body.source_note, 
        body.version,
        admin["username"]
    )
    logger.info("dataset %s written v%d by %s", dataset_id, version, admin["username"])
    
    return DatasetWriteResult(id=dataset_id, version=version, written=True, report=report)


@router.get("/products", response_model=list[ProductOut])
async def list_products(db: Db, _: Admin) -> list[dict]:
    return [from_doc(doc) for doc in await ProductRepository(db).list()]


@router.get("/products/{product_id}", response_model=ProductOut)
async def get_product(product_id: str, db: Db, _: Admin) -> dict:
    return from_doc(await ProductRepository(db).get(product_id))


@router.put("/products/{product_id}", response_model=ProductOut)
async def put_product(product_id: str,
                      body: ProductWrite,
                      db: Db, 
                      admin: Admin) -> dict:
    return from_doc(await ProductRepository(db).upsert(product_id, body.model_dump(), admin["username"]))


@router.delete("/products/{product_id}", status_code=204)
async def delete_product(product_id: str, 
                         db: Db, _: Admin
                         ) -> Response:
    await ProductRepository(db).delete(product_id)
    return Response(status_code=204)
