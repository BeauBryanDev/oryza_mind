from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import computed_field

from app.models.common import DocModel, ObjectIdStr, Timestamps
from app.models.diagnosis import DiseaseClass
"""
In-app re-check reminders. Created, moved and closed
by server rules only; the agent may mention one, never touch it. No SMS, no push.
"""

Reason = Literal["recheck_after_detection", "recheck_after_treatment"]
Status = Literal["pending", "done", "dismissed"]


class FollowUpSource(DocModel):
    kind: Literal["diagnosis", "phytosanitary"]
    # A diagnosis id, or "<cycle_id>:<application_number>" for a treatment.
    id: str


class FollowUp(Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
    cycle_id: ObjectIdStr
    # Canonical class, or null for a panicle check.
    disease: DiseaseClass | None = None
    reason: Reason
    source: FollowUpSource
    due_at: datetime
    status: Status = "pending"
    # The diagnosis that closed it.
    resolved_by: ObjectIdStr | None = None

    @computed_field
    @property
    def is_due(self) -> bool:
        due = self.due_at if self.due_at.tzinfo else self.due_at.replace(tzinfo=timezone.utc)
        return self.status == "pending" and due <= datetime.now(timezone.utc)
