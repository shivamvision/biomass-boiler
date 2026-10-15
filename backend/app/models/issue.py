from __future__ import annotations

import enum
import re
import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Column,
    DateTime,
    Enum,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Table,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.boiler import BoilerModel
    from app.models.conversation import Conversation
    from app.models.document import Document
    from app.models.taxonomy import FaultType
    from app.models.user import User


class IssueStatus(str, enum.Enum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"


class IssuePriority(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class AssistanceMethod(str, enum.Enum):
    """Which route the engineer took after starting a diagnosis."""

    AI_ASSISTANT = "ai_assistant"
    DOCUMENTATION = "documentation"


def _enum(enum_cls: type[enum.Enum], name: str) -> Enum:
    return Enum(
        enum_cls,
        name=name,
        native_enum=False,
        length=20,
        values_callable=lambda e: [m.value for m in e],
    )


# Documents the engineer consulted while diagnosing, so the office can see
# which manual actually solved (or failed to solve) the fault.
issue_documents = Table(
    "issue_documents",
    Base.metadata,
    Column("issue_id", ForeignKey("issues.id", ondelete="CASCADE"), primary_key=True),
    Column(
        "document_id",
        ForeignKey("documents.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    ),
    Column("created_at", DateTime(timezone=True), server_default=func.now(), nullable=False),
)


class Issue(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """A fault raised from the mobile app's Start Diagnose flow."""

    __tablename__ = "issues"

    # Human-friendly sequence for talking about a case on the phone: HS-2026-00042.
    number: Mapped[int] = mapped_column(Integer, Identity(), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[IssueStatus] = mapped_column(
        _enum(IssueStatus, "issue_status"), default=IssueStatus.OPEN, nullable=False, index=True
    )
    priority: Mapped[IssuePriority] = mapped_column(
        _enum(IssuePriority, "issue_priority"), default=IssuePriority.MEDIUM, nullable=False
    )
    assistance_method: Mapped[AssistanceMethod | None] = mapped_column(
        _enum(AssistanceMethod, "assistance_method")
    )
    serial_number: Mapped[str | None] = mapped_column(String(120))
    site_name: Mapped[str | None] = mapped_column(String(200))
    resolution_notes: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    boiler_model_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("boiler_models.id", ondelete="SET NULL"), index=True
    )
    # What went wrong; powers the dashboard's "Most common faults".
    fault_type_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("fault_types.id", ondelete="SET NULL"), index=True
    )
    reported_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )

    boiler_model: Mapped["BoilerModel | None"] = relationship()
    fault_type: Mapped["FaultType | None"] = relationship()
    reporter: Mapped["User | None"] = relationship()
    documents: Mapped[list["Document"]] = relationship(secondary=issue_documents)
    conversations: Mapped[list["Conversation"]] = relationship(back_populates="issue")

    __table_args__ = (Index("ix_issues_status_created", "status", "created_at"),)

    @property
    def reference(self) -> str:
        return format_reference(self.number, self.created_at)


def format_reference(number: int, created_at: datetime) -> str:
    """Case reference shown to people: HS-<year raised>-<number>."""
    return f"HS-{created_at.year}-{number:05d}"


def parse_reference(term: str) -> int | None:
    """The issue number from "HS-2026-00042", "hs-2026-42" or plain "42"."""
    match = re.fullmatch(r"(?:HS-\d{4}-)?0*(\d{1,9})", term.strip().upper())
    return int(match.group(1)) if match else None
