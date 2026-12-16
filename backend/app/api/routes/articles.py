from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_active_user, require_roles
from app.core.database import get_db
from app.models.enums import ArticleStatus, UserRole
from app.models.user import User
from app.schemas.article import (
    ArticleCreateRequest,
    ArticleListResponse,
    ArticleResponse,
    ArticleUpdateRequest,
)
from app.services.article_service import (
    ArticleForbiddenError,
    ArticleNotFoundError,
    create_article,
    delete_article,
    get_article,
    list_articles,
    publish_article,
    withdraw_article,
    update_article,
)

router = APIRouter(prefix="/articles", tags=["articles"])


@router.get("", response_model=ArticleListResponse, status_code=status.HTTP_200_OK)
def list_articles_endpoint(
    topic: str | None = Query(default=None, description="Optional topic filter."),
    search: str | None = Query(default=None, description="Optional search query."),
    author_id: int | None = Query(
        default=None,
        ge=1,
        description="Optional author user ID filter.",
    ),
    article_status: ArticleStatus | None = Query(
        default=None,
        alias="status",
        description="Optional status filter (draft or published).",
    ),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> ArticleListResponse:
    """List educational articles visible to the authenticated user."""
    return list_articles(
        db,
        current_user,
        topic=topic,
        search=search,
        author_id=author_id,
        status_filter=article_status,
    )


@router.get("/{article_id}", response_model=ArticleResponse, status_code=status.HTTP_200_OK)
def get_article_endpoint(
    article_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> ArticleResponse:
    """Retrieve a single educational article."""
    try:
        return get_article(db, current_user, article_id)
    except ArticleNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("", response_model=ArticleResponse, status_code=status.HTTP_201_CREATED)
def create_article_endpoint(
    payload: ArticleCreateRequest,
    current_author: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ArticleResponse:
    """Create a new educational article (moderator or admin only)."""
    return create_article(db, current_author, payload)


@router.patch("/{article_id}", response_model=ArticleResponse, status_code=status.HTTP_200_OK)
def update_article_endpoint(
    article_id: int,
    payload: ArticleUpdateRequest,
    current_author: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ArticleResponse:
    """Update an existing educational article (author or admin only)."""
    try:
        return update_article(db, current_author, article_id, payload)
    except ArticleNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ArticleForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/{article_id}/publish",
    response_model=ArticleResponse,
    status_code=status.HTTP_200_OK,
)
def publish_article_endpoint(
    article_id: int,
    current_author: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ArticleResponse:
    """Publish a draft educational article."""
    try:
        return publish_article(db, current_author, article_id)
    except ArticleNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ArticleForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/{article_id}/withdraw",
    response_model=ArticleResponse,
    status_code=status.HTTP_200_OK,
)
def withdraw_article_endpoint(
    article_id: int,
    current_author: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ArticleResponse:
    """Withdraw a published educational article back to draft status."""
    try:
        return withdraw_article(db, current_author, article_id)
    except ArticleNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ArticleForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.delete("/{article_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_article_endpoint(
    article_id: int,
    current_author: User = Depends(require_roles(UserRole.MODERATOR, UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> Response:
    """Permanently delete an educational article (author or admin only)."""
    try:
        delete_article(db, current_author, article_id)
    except ArticleNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ArticleForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
