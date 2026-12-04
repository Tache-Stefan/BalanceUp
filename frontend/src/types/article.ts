export type ArticleTopic = "Basics" | "Budgeting" | "Saving" | "Student Life";

export type ArticleStatus = "draft" | "published";

export const ARTICLE_TOPICS: readonly ArticleTopic[] = [
  "Basics",
  "Budgeting",
  "Saving",
  "Student Life",
];

export interface ArticleItem {
  id: number;
  author_id: number;
  author_name: string;
  title: string;
  topic: ArticleTopic;
  reading_time_minutes: number;
  excerpt: string;
  content: string;
  status: ArticleStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ArticleListResponse {
  items: ArticleItem[];
  published_count: number;
  draft_count: number;
}

export interface ArticleCreatePayload {
  title: string;
  topic: ArticleTopic;
  reading_time_minutes: number;
  content: string;
  status: ArticleStatus;
}

export interface ArticleUpdatePayload {
  title?: string;
  topic?: ArticleTopic;
  reading_time_minutes?: number;
  content?: string;
  status?: ArticleStatus;
}
