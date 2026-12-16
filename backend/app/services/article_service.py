from datetime import UTC, datetime
import math
import re

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.content import Article
from app.models.enums import ArticleStatus, UserRole
from app.models.user import User
from app.schemas.article import (
    ArticleCreateRequest,
    ArticleListResponse,
    ArticleResponse,
    ArticleUpdateRequest,
    normalize_article_topic,
)


class ArticleNotFoundError(Exception):
    """Raised when an educational article cannot be found or is not visible."""


class ArticleForbiddenError(Exception):
    """Raised when a user tries to modify an article they do not own."""


_MARKDOWN_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_MARKDOWN_DECORATION_RE = re.compile(r"[*_`~]+")
_HEADING_PREFIX_RE = re.compile(r"^#{1,6}\s*")
_BLOCKQUOTE_PREFIX_RE = re.compile(r"^>\s*")
_LIST_PREFIX_RE = re.compile(r"^(?:[-*+]\s+|\d+\.\s+)")
_WORD_RE = re.compile(r"\b\w+\b")
_WHITESPACE_RE = re.compile(r"\s+")

READING_WORDS_PER_MINUTE = 100
READING_CHARS_PER_MINUTE = 500


def _strip_markdown_plain_text(content: str) -> str:
    """Strip common markdown syntax from article content to obtain plain readable text."""
    plain_lines: list[str] = []
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        cleaned = _HEADING_PREFIX_RE.sub("", line)
        cleaned = _BLOCKQUOTE_PREFIX_RE.sub("", cleaned)
        cleaned = _LIST_PREFIX_RE.sub("", cleaned)
        cleaned = _MARKDOWN_LINK_RE.sub(r"\1", cleaned)
        cleaned = _MARKDOWN_DECORATION_RE.sub("", cleaned).strip()
        if cleaned:
            plain_lines.append(cleaned)
    return " ".join(plain_lines)


def calculate_reading_time_minutes(content: str) -> int:
    """Estimate reading time in whole minutes from word and character counts (minimum 1 min)."""
    plain_text = _strip_markdown_plain_text(content)
    word_count = len(_WORD_RE.findall(plain_text))
    char_count = len(_WHITESPACE_RE.sub("", plain_text))
    estimated = max(
        word_count / READING_WORDS_PER_MINUTE,
        char_count / READING_CHARS_PER_MINUTE,
    )
    return max(1, math.ceil(estimated))


def build_article_excerpt(content: str, max_length: int = 155) -> str:
    """Derive a clean, single-paragraph plain-text excerpt from markdown article content."""
    paragraphs: list[str] = []
    for raw_line in content.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("#") or line.startswith(">"):
            continue
        cleaned = _LIST_PREFIX_RE.sub("", line)
        cleaned = _MARKDOWN_LINK_RE.sub(r"\1", cleaned)
        cleaned = _MARKDOWN_DECORATION_RE.sub("", cleaned).strip()
        if cleaned:
            paragraphs.append(cleaned)

    if not paragraphs:
        fallback_lines: list[str] = []
        for raw_line in content.splitlines():
            line = raw_line.strip()
            if not line:
                continue
            cleaned = _HEADING_PREFIX_RE.sub("", line)
            cleaned = _BLOCKQUOTE_PREFIX_RE.sub("", cleaned)
            cleaned = _LIST_PREFIX_RE.sub("", cleaned)
            cleaned = _MARKDOWN_LINK_RE.sub(r"\1", cleaned)
            cleaned = _MARKDOWN_DECORATION_RE.sub("", cleaned).strip()
            if cleaned:
                fallback_lines.append(cleaned)
        source = " ".join(fallback_lines)
    else:
        source = " ".join(paragraphs)

    collapsed = " ".join(source.split())
    if len(collapsed) <= max_length:
        return collapsed
    truncated = collapsed[: max_length - 1].rsplit(" ", 1)[0].rstrip(".,;:")
    return f"{truncated}…"


def to_article_response(article: Article) -> ArticleResponse:
    """Serialize an Article ORM model (with author loaded) into ArticleResponse."""
    author_name = article.author.display_name if article.author else "Financial Education Team"
    return ArticleResponse(
        id=article.id,
        author_id=article.author_id,
        author_name=author_name,
        title=article.title,
        topic=article.topic,
        reading_time_minutes=article.reading_time_minutes,
        excerpt=build_article_excerpt(article.content),
        content=article.content,
        status=article.status,
        published_at=article.published_at,
        created_at=article.created_at,
        updated_at=article.updated_at,
    )


def _visibility_filter(current_user: User):
    if current_user.role == UserRole.ADMIN:
        return None
    if current_user.role == UserRole.MODERATOR:
        return or_(
            Article.status == ArticleStatus.PUBLISHED,
            Article.author_id == current_user.id,
        )
    return Article.status == ArticleStatus.PUBLISHED


def _can_manage_article(current_user: User, article: Article) -> bool:
    if current_user.role == UserRole.ADMIN:
        return True
    if current_user.role == UserRole.MODERATOR and article.author_id == current_user.id:
        return True
    return False


def list_articles(
    db: Session,
    current_user: User,
    *,
    topic: str | None = None,
    search: str | None = None,
    author_id: int | None = None,
    status_filter: ArticleStatus | None = None,
) -> ArticleListResponse:
    """List educational articles visible to the current user with optional filters."""
    visibility = _visibility_filter(current_user)

    published_count_stmt = select(func.count(Article.id)).where(
        Article.status == ArticleStatus.PUBLISHED
    )
    published_count = int(db.scalar(published_count_stmt) or 0)

    if current_user.role == UserRole.ADMIN:
        draft_count = int(
            db.scalar(select(func.count(Article.id)).where(Article.status == ArticleStatus.DRAFT))
            or 0
        )
    elif current_user.role == UserRole.MODERATOR:
        draft_count = int(
            db.scalar(
                select(func.count(Article.id)).where(
                    and_(
                        Article.status == ArticleStatus.DRAFT,
                        Article.author_id == current_user.id,
                    )
                )
            )
            or 0
        )
    else:
        draft_count = 0

    stmt = select(Article).options(joinedload(Article.author))
    if visibility is not None:
        stmt = stmt.where(visibility)

    if author_id is not None:
        stmt = stmt.where(Article.author_id == author_id)

    if status_filter is not None:
        if status_filter == ArticleStatus.DRAFT and current_user.role == UserRole.USER:
            return ArticleListResponse(
                items=[],
                published_count=published_count,
                draft_count=0,
            )
        stmt = stmt.where(Article.status == status_filter)

    if topic and topic.strip():
        canonical_topic = str(normalize_article_topic(topic))
        stmt = stmt.where(func.lower(Article.topic) == canonical_topic.lower())

    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Article.title.ilike(pattern),
                Article.content.ilike(pattern),
                Article.topic.ilike(pattern),
            )
        )

    stmt = stmt.order_by(
        Article.published_at.desc().nulls_last(),
        Article.updated_at.desc(),
        Article.id.desc(),
    )
    articles = db.scalars(stmt).unique().all()
    return ArticleListResponse(
        items=[to_article_response(article) for article in articles],
        published_count=published_count,
        draft_count=draft_count,
    )


def get_article(db: Session, current_user: User, article_id: int) -> ArticleResponse:
    """Fetch a single educational article if visible to the current user."""
    article = db.scalar(
        select(Article).options(joinedload(Article.author)).where(Article.id == article_id)
    )
    if article is None:
        raise ArticleNotFoundError("Article not found.")

    if article.status != ArticleStatus.PUBLISHED and not _can_manage_article(current_user, article):
        raise ArticleNotFoundError("Article not found.")

    return to_article_response(article)


def create_article(
    db: Session,
    author: User,
    payload: ArticleCreateRequest,
) -> ArticleResponse:
    """Create a new educational article as draft or immediately published."""
    now = datetime.now(UTC)
    article = Article(
        author_id=author.id,
        title=payload.title,
        topic=payload.topic,
        reading_time_minutes=calculate_reading_time_minutes(payload.content),
        content=payload.content,
        status=payload.status,
        published_at=now if payload.status == ArticleStatus.PUBLISHED else None,
        created_at=now,
        updated_at=now,
    )
    db.add(article)
    db.commit()
    db.refresh(article)
    article.author = author
    return to_article_response(article)


def update_article(
    db: Session,
    current_user: User,
    article_id: int,
    payload: ArticleUpdateRequest,
) -> ArticleResponse:
    """Update an existing educational article (author or admin only)."""
    article = db.scalar(
        select(Article).options(joinedload(Article.author)).where(Article.id == article_id)
    )
    if article is None:
        raise ArticleNotFoundError("Article not found.")
    if not _can_manage_article(current_user, article):
        raise ArticleForbiddenError("You do not have permission to edit this article.")

    now = datetime.now(UTC)
    if payload.title is not None:
        article.title = payload.title
    if payload.topic is not None:
        article.topic = payload.topic
    if payload.content is not None:
        article.content = payload.content
        article.reading_time_minutes = calculate_reading_time_minutes(payload.content)
    if payload.status is not None:
        article.status = payload.status
        if payload.status == ArticleStatus.PUBLISHED:
            article.published_at = article.published_at or now
        else:
            article.published_at = None

    article.updated_at = now
    db.commit()
    db.refresh(article)
    return to_article_response(article)


def publish_article(db: Session, current_user: User, article_id: int) -> ArticleResponse:
    """Publish a draft article."""
    return update_article(
        db,
        current_user,
        article_id,
        ArticleUpdateRequest(status=ArticleStatus.PUBLISHED),
    )


def withdraw_article(db: Session, current_user: User, article_id: int) -> ArticleResponse:
    """Withdraw a published article back to draft status."""
    return update_article(
        db,
        current_user,
        article_id,
        ArticleUpdateRequest(status=ArticleStatus.DRAFT),
    )


def delete_article(db: Session, current_user: User, article_id: int) -> None:
    """Permanently delete an educational article (author or admin only)."""
    article = db.scalar(select(Article).where(Article.id == article_id))
    if article is None:
        raise ArticleNotFoundError("Article not found.")
    if not _can_manage_article(current_user, article):
        raise ArticleForbiddenError("You do not have permission to delete this article.")

    db.delete(article)
    db.commit()
