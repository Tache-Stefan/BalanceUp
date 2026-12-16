import type {
  ArticleCreatePayload,
  ArticleItem,
  ArticleListResponse,
  ArticleStatus,
  ArticleTopic,
  ArticleUpdatePayload,
} from "../types/article";
import { apiRequest } from "./api";

const ARTICLES_PREFIX = "/api/v1/articles";

export interface ListArticlesParams {
  topic?: ArticleTopic;
  search?: string;
  author_id?: number;
  status?: ArticleStatus;
}

export function listArticles(params: ListArticlesParams = {}): Promise<ArticleListResponse> {
  const searchParams = new URLSearchParams();
  if (params.topic) {
    searchParams.set("topic", params.topic);
  }
  if (params.search && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params.author_id !== undefined) {
    searchParams.set("author_id", String(params.author_id));
  }
  if (params.status) {
    searchParams.set("status", params.status);
  }
  const query = searchParams.toString();
  return apiRequest<ArticleListResponse>(`${ARTICLES_PREFIX}${query ? `?${query}` : ""}`, {
    method: "GET",
    auth: true,
  });
}

export function getArticle(articleId: number): Promise<ArticleItem> {
  return apiRequest<ArticleItem>(`${ARTICLES_PREFIX}/${articleId}`, {
    method: "GET",
    auth: true,
  });
}

export function createArticle(payload: ArticleCreatePayload): Promise<ArticleItem> {
  return apiRequest<ArticleItem>(ARTICLES_PREFIX, {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export function updateArticle(
  articleId: number,
  payload: ArticleUpdatePayload,
): Promise<ArticleItem> {
  return apiRequest<ArticleItem>(`${ARTICLES_PREFIX}/${articleId}`, {
    method: "PATCH",
    auth: true,
    body: payload,
  });
}

export function publishArticle(articleId: number): Promise<ArticleItem> {
  return apiRequest<ArticleItem>(`${ARTICLES_PREFIX}/${articleId}/publish`, {
    method: "POST",
    auth: true,
  });
}

export function withdrawArticle(articleId: number): Promise<ArticleItem> {
  return apiRequest<ArticleItem>(`${ARTICLES_PREFIX}/${articleId}/withdraw`, {
    method: "POST",
    auth: true,
  });
}

export function deleteArticle(articleId: number): Promise<void> {
  return apiRequest<void>(`${ARTICLES_PREFIX}/${articleId}`, {
    method: "DELETE",
    auth: true,
  });
}
