from datetime import date
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.timestamps import UTCDateTime


class AssistantChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    project_id: Optional[int] = None
    conversation_id: Optional[int] = Field(default=None, gt=0)
    history: List[AssistantChatTurn] = Field(default_factory=list, max_length=8)


class AssistantSource(BaseModel):
    document_id: int
    filename: str
    project_id: Optional[int] = None


class AssistantApprovalAction(BaseModel):
    company_id: int
    user_id: int
    full_name: str
    email: str


class AssistantChatResponse(BaseModel):
    answer: str
    sources: List[AssistantSource] = Field(default_factory=list)
    approval_action: Optional[AssistantApprovalAction] = None
    conversation_id: int


class AssistantConversationMessage(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    sources: List[AssistantSource] = Field(default_factory=list)


class AssistantConversationSummary(BaseModel):
    id: int
    title: str
    project_id: Optional[int] = None
    created_at: UTCDateTime
    updated_at: UTCDateTime


class AssistantConversationDetail(AssistantConversationSummary):
    messages: List[AssistantConversationMessage] = Field(default_factory=list)


class AssistantUploadResponse(BaseModel):
    document_id: int
    filename: str
    project_id: Optional[int] = None
    character_count: int


class PlannedTask(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)
    description: str = Field(default="", max_length=4000)
    priority: str = "MEDIUM"
    estimated_hours: float = Field(default=4, ge=0, le=500)
    start_date: date
    due_date: date
    skills_required: List[str] = Field(default_factory=list)
    assignee_id: Optional[int] = None
    assignee_name: Optional[str] = None


class PlannedMember(BaseModel):
    user_id: int
    role_in_project: str = "Contributor"
    member_name: Optional[str] = None


class ProjectPlan(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    description: str = Field(..., max_length=4000)
    start_date: date
    target_end_date: date
    members: List[PlannedMember] = Field(default_factory=list)
    tasks: List[PlannedTask] = Field(..., min_length=1, max_length=40)


class AssistantDraftResponse(BaseModel):
    draft_id: int
    plan: ProjectPlan
    note: str


class AssistantDraftConfirm(BaseModel):
    draft_id: int = Field(..., gt=0)


class AssistantProjectCreated(BaseModel):
    project_id: int
    project_name: str
    task_count: int
    member_count: int
