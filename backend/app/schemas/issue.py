import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.issue import AssistanceMethod, IssuePriority, IssueStatus
from app.schemas.document import BoilerModelBrief, DocumentRead, UploaderBrief
from app.schemas.taxonomy import FaultTypeBrief


class IssueCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=10_000)
    priority: IssuePriority = IssuePriority.MEDIUM
    boiler_model_id: uuid.UUID | None = None
    fault_type_id: uuid.UUID | None = None
    serial_number: str | None = Field(default=None, max_length=120)
    site_name: str | None = Field(default=None, max_length=200)
    assistance_method: AssistanceMethod | None = Field(
        default=None, description="Omit to infer it from the attached conversations/documents"
    )
    # A diagnosis done before the case was logged: attach what was used.
    conversation_ids: list[uuid.UUID] = Field(default_factory=list, max_length=50)
    document_ids: list[uuid.UUID] = Field(default_factory=list, max_length=100)


class IssueUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, min_length=1, max_length=10_000)
    status: IssueStatus | None = None
    priority: IssuePriority | None = None
    boiler_model_id: uuid.UUID | None = None
    fault_type_id: uuid.UUID | None = None
    serial_number: str | None = Field(default=None, max_length=120)
    site_name: str | None = Field(default=None, max_length=200)
    assistance_method: AssistanceMethod | None = None
    resolution_notes: str | None = Field(default=None, max_length=10_000)


class IssueRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    reference: str
    title: str
    description: str
    status: IssueStatus
    priority: IssuePriority
    assistance_method: AssistanceMethod | None
    serial_number: str | None
    site_name: str | None
    resolution_notes: str | None
    resolved_at: datetime | None
    created_at: datetime
    updated_at: datetime
    boiler_model: BoilerModelBrief | None = None
    fault_type: FaultTypeBrief | None = None
    reporter: UploaderBrief | None = None


class ConversationBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    last_message_at: datetime | None
    created_at: datetime


class IssueDetail(IssueRead):
    documents: list[DocumentRead] = []
    conversations: list[ConversationBrief] = []


class IssueDocumentLink(BaseModel):
    document_id: uuid.UUID


class IssueStats(BaseModel):
    total: int
    open_total: int
    by_status: dict[str, int]
    by_priority: dict[str, int]
