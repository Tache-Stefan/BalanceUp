from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ArticleStatus

ArticleTopic = Literal["Basics", "Budgeting", "Saving", "Student Life"]

_TOPIC_CANONICAL_MAP: dict[str, ArticleTopic] = {
    "basics": "Basics",
    "budgeting basics": "Basics",
    "budgeting": "Budgeting",
    "saving": "Saving",
    "savings": "Saving",
    "student life": "Student Life",
}


def normalize_article_topic(value: object) -> object:
    if isinstance(value, str):
        key = value.strip().lower()
        if key in _TOPIC_CANONICAL_MAP:
            return _TOPIC_CANONICAL_MAP[key]
        return value.strip()
    return value


class ArticleCreateRequest(BaseModel):
    """Payload for creating a new educational article."""

    title: str = Field(..., min_length=3, max_length=200)
    topic: ArticleTopic = "Basics"
    reading_time_minutes: int = Field(default=3, ge=1, le=60)
    content: str = Field(..., min_length=10, max_length=20000)
    status: ArticleStatus = ArticleStatus.DRAFT

    @field_validator("title", "content", mode="before")
    @classmethod
    def strip_text(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("topic", mode="before")
    @classmethod
    def canonicalize_topic(cls, value: object) -> object:
        return normalize_article_topic(value)


class ArticleUpdateRequest(BaseModel):
    """Payload for updating an existing educational article."""

    title: str | None = Field(default=None, min_length=3, max_length=200)
    topic: ArticleTopic | None = None
    reading_time_minutes: int | None = Field(default=None, ge=1, le=60)
    content: str | None = Field(default=None, min_length=10, max_length=20000)
    status: ArticleStatus | None = None

    @field_validator("title", "content", mode="before")
    @classmethod
    def strip_optional_text(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("topic", mode="before")
    @classmethod
    def canonicalize_optional_topic(cls, value: object) -> object:
        if value is None:
            return None
        return normalize_article_topic(value)


class ArticleResponse(BaseModel):
    """Public or draft representation of an educational article."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    author_id: int
    author_name: str
    title: str
    topic: str
    reading_time_minutes: int
    excerpt: str
    content: str
    status: ArticleStatus
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ArticleListResponse(BaseModel):
    """Paginated/filtered list of articles plus publication summary counts."""

    items: list[ArticleResponse]
    published_count: int
    draft_count: int
