from datetime import date, datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator
import re


ExperienceLevel = Literal["beginner", "intermediate", "advanced"]
TaskStatus = Literal["not_started", "in_progress", "completed", "skipped", "saved_for_later"]
ResourceStatus = Literal["not_started", "in_progress", "completed", "saved_for_later"]
ProblemStatus = Literal["not_started", "attempted", "solved", "needs_revision"]
NoteCategory = Literal[
    "key_observation",
    "algorithmic_approach",
    "mistakes",
    "edge_cases",
    "complexity_analysis",
    "alternative_solution",
    "revision_notes",
    "general",
]
RevisionStatus = Literal["pending", "completed", "skipped", "rescheduled"]


USERNAME_REGEX = re.compile(r"^[A-Za-z0-9_]{3,30}$")


def _validate_username_format(v: Optional[str], allow_empty: bool = False) -> Optional[str]:
    if v is None:
        return None
    if allow_empty and v == "":
        return None
    if not USERNAME_REGEX.fullmatch(v):
        raise ValueError("Username may only contain A-Z, a-z, 0-9, and _ (3-30 characters)")
    return v


class OnboardingStepUpdate(BaseModel):
    current_step: Optional[int] = Field(default=None, ge=1, le=9)
    full_name: Optional[str] = Field(default=None, max_length=120)
    username: Optional[str] = Field(default=None, max_length=30)
    avatar_url: Optional[str] = None
    bio: Optional[str] = Field(default=None, max_length=500)
    country: Optional[str] = Field(default=None, max_length=80)
    learning_goals: Optional[List[str]] = None
    experience_level: Optional[ExperienceLevel] = None
    preferred_platforms: Optional[List[str]] = None
    daily_study_goal_minutes: Optional[int] = Field(default=None, ge=10, le=720)
    preferred_study_days: Optional[List[str]] = None
    timezone: Optional[str] = Field(default=None, max_length=64)

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: Optional[str]) -> Optional[str]:
        return _validate_username_format(v, allow_empty=True)


class OnboardingCompleteRequest(OnboardingStepUpdate):
    full_name: str = Field(min_length=1, max_length=120)
    username: str = Field(min_length=3, max_length=30)
    roadmap_id: Optional[str] = None
    start_date: Optional[date] = None

    @field_validator("username")
    @classmethod
    def validate_username_required(cls, v: str) -> str:
        res = _validate_username_format(v, allow_empty=False)
        assert res is not None
        return res


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    username: Optional[str] = Field(default=None, max_length=30)
    avatar_url: Optional[str] = None
    bio: Optional[str] = Field(default=None, max_length=500)
    country: Optional[str] = Field(default=None, max_length=80)
    learning_goals: Optional[List[str]] = None
    experience_level: Optional[ExperienceLevel] = None
    preferred_platforms: Optional[List[str]] = None
    daily_study_goal_minutes: Optional[int] = Field(default=None, ge=10, le=720)
    preferred_study_days: Optional[List[str]] = None
    timezone: Optional[str] = Field(default=None, max_length=64)
    theme: Optional[Literal["dark", "light", "system"]] = None
    notifications_enabled: Optional[bool] = None
    contest_reminders_enabled: Optional[bool] = None
    daily_study_reminder_enabled: Optional[bool] = None
    default_contest_reminder_mins: Optional[int] = Field(default=None, ge=5, le=10080)
    revision_intervals_days: Optional[List[int]] = None

    @field_validator("username")
    @classmethod
    def validate_username(cls, v: Optional[str]) -> Optional[str]:
        return _validate_username_format(v, allow_empty=False)


class DeleteAccountRequest(BaseModel):
    confirmation_text: str = Field(..., description="Must equal DELETE MY ACCOUNT")


class DeviceRegisterRequest(BaseModel):
    device_identifier: str = Field(min_length=3, max_length=200)
    device_name: Optional[str] = None
    platform: Literal["web", "android"]
    fcm_token: Optional[str] = None
    app_version: Optional[str] = None


class EnrollRequest(BaseModel):
    start_date: Optional[date] = None
    daily_study_goal_minutes: Optional[int] = Field(default=None, ge=10, le=720)
    preferred_study_days: Optional[List[str]] = None
    timezone: Optional[str] = None


class EnrollmentPatchRequest(BaseModel):
    status: Optional[Literal["active", "paused", "completed", "abandoned"]] = None
    current_day_number: Optional[int] = Field(default=None, ge=1)
    daily_study_goal_minutes: Optional[int] = Field(default=None, ge=10, le=720)
    preferred_study_days: Optional[List[str]] = None
    timezone: Optional[str] = None


class TaskProgressPatch(BaseModel):
    enrollment_id: str
    status: TaskStatus
    scheduled_date: Optional[date] = None
    personal_note: Optional[str] = None


class ResourceProgressPatch(BaseModel):
    status: Optional[ResourceStatus] = None
    is_bookmarked: Optional[bool] = None
    personal_note: Optional[str] = None


class ProblemProgressPatch(BaseModel):
    status: ProblemStatus
    time_spent_seconds: Optional[int] = Field(default=None, ge=0)
    saved_solution_ref: Optional[str] = None


class ProblemAttemptCreate(BaseModel):
    verdict: str = Field(default="attempted", max_length=60)
    language: Optional[str] = Field(default=None, max_length=40)
    duration_seconds: Optional[int] = Field(default=None, ge=0)
    notes: Optional[str] = None


class ProblemTestCaseInput(BaseModel):
    name: str = Field(default="Case 1", max_length=40)
    input: str = Field(default="", max_length=20000)
    expected_output: str = Field(default="", max_length=20000)


class ProblemRunRequest(BaseModel):
    language: str = Field(min_length=1, max_length=32)
    code: str = Field(min_length=1, max_length=100000)
    test_cases: List[ProblemTestCaseInput] = Field(default_factory=list, max_length=15)


class ProblemNoteCreate(BaseModel):
    category: NoteCategory = "general"
    title: Optional[str] = Field(default=None, max_length=150)
    content_markdown: str = Field(min_length=1)


class ProblemNoteUpdate(BaseModel):
    category: Optional[NoteCategory] = None
    title: Optional[str] = Field(default=None, max_length=150)
    content_markdown: Optional[str] = Field(default=None, min_length=1)


class BookmarkToggleRequest(BaseModel):
    folder: str = Field(default="default", max_length=60)
    bookmarked: Optional[bool] = None


class RevisionPatchRequest(BaseModel):
    status: RevisionStatus
    due_date: Optional[date] = None
    revision_notes: Optional[str] = None


class PlatformConnectRequest(BaseModel):
    handle: str = Field(min_length=1, max_length=80)


class StudySessionStartRequest(BaseModel):
    enrollment_id: Optional[str] = None
    topic_id: Optional[str] = None
    problem_id: Optional[str] = None
    notes: Optional[str] = None


class ContestRegistrationPatch(BaseModel):
    registration_status: Literal["discovered", "registered", "participated", "missed", "completed"]
    post_contest_notes: Optional[str] = None


class ContestReminderCreate(BaseModel):
    remind_before_minutes: Optional[int] = Field(default=None, ge=1)
    remind_at_utc: datetime


class SyncMutationItem(BaseModel):
    queue_id: int
    entity_type: Literal[
        "task_progress",
        "problem_progress",
        "problem_note",
        "revision",
        "bookmark",
        "contest_reg",
        "reminder",
    ]
    entity_id: str
    operation: Literal["upsert", "delete"]
    base_sync_version: int = 1
    client_updated_at: Optional[datetime] = None
    payload: Dict[str, Any] = Field(default_factory=dict)


class SyncBatchRequest(BaseModel):
    device_id: Optional[str] = None
    mutations: List[SyncMutationItem] = Field(..., max_length=200)


class AdminTopicUpsert(BaseModel):
    topic_serial: int = Field(ge=1)
    name: str = Field(min_length=2, max_length=200)
    level_number: int = Field(ge=0, le=20)
    level_name: str = Field(min_length=2, max_length=120)
    category: Optional[str] = None
    description: Optional[str] = None
    target_problem_count: int = Field(default=0, ge=0)


class AdminProblemUpsert(BaseModel):
    problem_serial: Optional[int] = Field(default=None, ge=1)
    platform: Literal["leetcode", "codeforces", "cses", "atcoder", "codechef", "other"]
    external_problem_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=250)
    url: str = Field(min_length=8)
    difficulty: Literal["Easy", "Medium", "Hard"]
    tags: List[str] = Field(default_factory=list)


class AdminResourceUpsert(BaseModel):
    title: str = Field(min_length=2, max_length=250)
    resource_type: Literal[
        "youtube_video", "youtube_playlist", "website", "article", "course", "documentation", "other"
    ]
    url: str = Field(min_length=8)
    publisher_or_channel: Optional[str] = None
    description: Optional[str] = None
    estimated_duration_minutes: Optional[int] = Field(default=None, ge=1)
