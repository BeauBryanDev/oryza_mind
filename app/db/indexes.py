from __future__ import annotations

import logging

from pymongo import ASCENDING, DESCENDING, IndexModel
from pymongo.asynchronous.database import AsyncDatabase

logger = logging.getLogger(__name__)

# chat expires 180 days after it was written.
CHAT_TTL_SECONDS = 180 * 24 * 3600

# the single place indexes are declared. create_indexes is
# idempotent, so this runs on every startup.
INDEXES: dict[str, list[IndexModel]] = {
    "farmers": [IndexModel([("phone_e164", ASCENDING)], unique=True)],
    "plots": [
        IndexModel(
            [("farmer_id", ASCENDING), 
             ("farm_name", ASCENDING), 
             ("lot_name", ASCENDING)],
            unique=True,
        )
    ],
    "productive_cycles": [
        IndexModel([
            ("farmer_id", ASCENDING), 
            ("plot_id", ASCENDING),
            ("info.year", DESCENDING),
            ("info.semester", DESCENDING),
        ]),
        # One rice crop per lot per semester.
        IndexModel(
            [("plot_id", ASCENDING), 
             ("info.year", ASCENDING), 
             ("info.semester", ASCENDING)],
            unique=True,
        ),
    ],
    "collaborators": [IndexModel([("farmer_id", ASCENDING), 
                                  ("name", ASCENDING)])],
    "admin_users": [IndexModel([("username", ASCENDING)], 
                               unique=True)],
    "diagnoses": [
        IndexModel([("farmer_id", ASCENDING), 
                    ("cycle_id", ASCENDING), 
                    ("taken_at", DESCENDING)])
    ],
    "conversations": [
        IndexModel([("farmer_id", ASCENDING), 
                    ("last_message_at", DESCENDING)]),
        IndexModel([("last_message_at", ASCENDING)], 
                   expireAfterSeconds=CHAT_TTL_SECONDS),
    ],
    "messages": [
        IndexModel([("conversation_id", ASCENDING), 
                    ("created_at", ASCENDING)]),
        IndexModel([("created_at", ASCENDING)], 
                   expireAfterSeconds=CHAT_TTL_SECONDS),
    ],
    "follow_ups": [
        IndexModel([("farmer_id", ASCENDING), 
                    ("status", ASCENDING), 
                    ("due_at", ASCENDING)]),
        IndexModel(
            [("cycle_id", ASCENDING), 
             ("disease", ASCENDING)],
            unique=True,
            partialFilterExpression={"status": "pending"},
        ),
    ],
}


async def ensure_indexes(db: AsyncDatabase) -> None:
    
    for name, models in INDEXES.items():
        await db[name].create_indexes(models)
        
    logger.info("mongo indexes ensured on %d collections", len(INDEXES))
