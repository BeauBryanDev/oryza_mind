from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Query

from app.models.follow_up import FollowUp
from app.routers.deps import FollowUps
"""In-app re-check reminders. Shown on login and on the cycle page; never SMS or push."""

router = APIRouter(prefix="/follow-ups", tags=["follow-ups"])


@router.get("", response_model=list[FollowUp])
async def list_follow_ups(
    follow_ups: FollowUps,
    status: Literal["pending", "done", "dismissed"] | None = Query(default="pending"),
    cycle_id: str | None = Query(default=None, alias="cycleId"),
) -> list[FollowUp]:
    return await follow_ups.list(status, cycle_id)


@router.get("/{follow_up_id}", response_model=FollowUp)
async def get_follow_up(follow_up_id: str, follow_ups: FollowUps) -> FollowUp:
    return await follow_ups.get(follow_up_id)


@router.post("/{follow_up_id}/dismiss", response_model=FollowUp)
async def dismiss_follow_up(follow_up_id: str, follow_ups: FollowUps) -> FollowUp:
    # Done is set only by a new diagnosis; the farmer can only dismiss.
    return await follow_ups.dismiss(follow_up_id)
