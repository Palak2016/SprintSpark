from datetime import date
import re
from typing import List, Optional
from urllib.parse import urlsplit
from pydantic import BaseModel, Field, ConfigDict
from pydantic import field_validator
from app.schemas.auth import UserSimple
from app.schemas.timestamps import UTCDateTime


class WorkLogCreate(BaseModel):
    task_id: int
    hours_spent: float = Field(..., gt=0.0, le=24.0)
    notes: Optional[str] = None
    log_date: Optional[date] = None


class WorkLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: int
    user_id: int
    hours_spent: float
    notes: Optional[str] = None
    log_date: date
    created_at: UTCDateTime
    user: Optional[UserSimple] = None


class DailyUpdateCreate(BaseModel):
    task_id: int
    analysis_token: Optional[str] = None
    # Indexes of previewed signals the employee removed before submitting.
    rejected_signal_indexes: List[int] = Field(default_factory=list, max_length=20)
    is_blocked: bool = False
    blocker_notes: Optional[str] = None
    update_notes: str = Field(..., min_length=5, max_length=4000)
    github_commit_url: Optional[str] = Field(None, max_length=2048)
    date: Optional[date] = None

    @field_validator("github_commit_url")
    @classmethod
    def validate_github_commit_url(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not value.strip():
            return None

        value = value.strip()
        parsed = urlsplit(value)
        if (
            parsed.scheme != "https"
            or parsed.netloc.lower() != "github.com"
            or not re.fullmatch(
                r"/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/commit/[0-9a-fA-F]{7,64}/?",
                parsed.path,
            )
        ):
            raise ValueError(
                "Provide a direct HTTPS GitHub commit-page URL with the actual "
                "owner, repository, and commit SHA, such as "
                "https://github.com/acme/project/commit/0123456789abcdef0123456789abcdef01234567."
            )
        return value


class DailyUpdateProgressAnalysisRequest(BaseModel):
    task_id: int
    update_notes: str = Field(..., min_length=5, max_length=4000)
    manual_progress_pct: Optional[int] = Field(None, ge=0, le=100)


class ExtractedSignalOut(BaseModel):
    """One validated item extracted from the update, shown for review."""
    index: int
    kind: str
    related_task_id: Optional[int] = None
    related_task_title: Optional[str] = None
    effort_share: Optional[float] = None
    evidence: str


class DailyUpdateProgressAnalysisOut(BaseModel):
    progress_pct: int = Field(..., ge=0, le=100)
    explanation: str = Field(..., min_length=1, max_length=500)
    analysis_token: str = Field(..., min_length=1)
    signals: List[ExtractedSignalOut] = []
    ai_available: bool = True


class DailyUpdateAgendaDriftOut(BaseModel):
    alignment_status: str
    alignment_score: int = Field(..., ge=0, le=100)
    confidence_score: int = Field(..., ge=0, le=100)
    drift_explanation: str
    recommended_actions: List[str] = Field(default_factory=list)
    manager_notified: bool = False
    recovery_proposal_id: Optional[int] = None
    recovery_proposal_status: Optional[str] = None


class DailyUpdateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: int
    user_id: int
    progress_pct: int
    is_blocked: bool
    blocker_notes: Optional[str] = None
    update_notes: Optional[str] = None
    github_commit_url: Optional[str] = None
    date: date
    created_at: UTCDateTime
    user: Optional[UserSimple] = None


class DailyUpdateSubmissionOut(DailyUpdateOut):
    agenda_drift: Optional[DailyUpdateAgendaDriftOut] = None
    agenda_drift_note: Optional[str] = None


class GitHubRepoInfoOut(BaseModel):
    owner: str
    name: str
    full_name: str
    html_url: str
    is_private: Optional[bool] = None
    default_branch: Optional[str] = None


class GitHubCommitInfoOut(BaseModel):
    sha: str
    short_sha: str
    html_url: str
    message: str
    author_name: Optional[str] = None
    author_email: Optional[str] = None
    author_login: Optional[str] = None
    authored_at: Optional[str] = None
    committer_name: Optional[str] = None
    committed_at: Optional[str] = None
    verified_signature: Optional[bool] = None
    parent_shas: List[str] = Field(default_factory=list)


class GitHubCommitStatsOut(BaseModel):
    additions: int
    deletions: int
    total: int
    files_changed: int


class GitHubCommitFileOut(BaseModel):
    filename: str
    status: str
    additions: int
    deletions: int
    changes: int
    patch_preview: Optional[str] = None


class GitHubCommitVerificationOut(BaseModel):
    daily_update_id: int
    commit_url: str
    verified: bool
    status: str
    message: str
    repository: Optional[GitHubRepoInfoOut] = None
    commit: Optional[GitHubCommitInfoOut] = None
    stats: Optional[GitHubCommitStatsOut] = None
    files: List[GitHubCommitFileOut] = Field(default_factory=list)
    checked_at: UTCDateTime
