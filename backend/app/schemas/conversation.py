import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.conversation import MessageRole
from app.models.issue import IssueStatus
from app.schemas.document import BoilerModelBrief, SearchHit


class ConversationCreate(BaseModel):
    title: str | None = Field(
        default=None,
        max_length=200,
        description="Omit to name the conversation after its first message.",
    )
    issue_id: uuid.UUID | None = None
    boiler_model_id: uuid.UUID | None = None


class ConversationUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    # Attach a diagnosis to a case logged afterwards; null detaches it.
    issue_id: uuid.UUID | None = None


class MessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=4000)


class MessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: MessageRole
    content: str
    sources: list[SearchHit]
    provider: str | None
    model: str | None
    created_at: datetime


class IssueBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    reference: str
    title: str
    status: IssueStatus


class ConversationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    issue_id: uuid.UUID | None
    boiler_model: BoilerModelBrief | None = None
    issue: IssueBrief | None = None
    last_message_at: datetime | None
    created_at: datetime
    updated_at: datetime
    message_count: int = 0
    last_message_preview: str | None = None


class ConversationDetail(ConversationRead):
    messages: list[MessageRead] = []


class MessageExchange(BaseModel):
    """What sending a message returns: the stored question and its answer."""

    user_message: MessageRead
    assistant_message: MessageRead
