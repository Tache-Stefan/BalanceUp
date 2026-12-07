import type { CategoryItem, CategoryType } from "../types/budget";
import { apiRequest } from "./api";

const CATEGORIES_PREFIX = "/api/v1/categories";

export interface CategoryCreatePayload {
  name: string;
  type: CategoryType;
}

export interface CategoryUpdatePayload {
  name?: string;
  is_active?: boolean;
}

export function listManageableCategories(type?: CategoryType): Promise<CategoryItem[]> {
  const query = type ? `?type=${encodeURIComponent(type)}` : "";
  return apiRequest<CategoryItem[]>(`${CATEGORIES_PREFIX}/manage${query}`, {
    method: "GET",
    auth: true,
  });
}

export function createPersonalCategory(payload: CategoryCreatePayload): Promise<CategoryItem> {
  return apiRequest<CategoryItem>(CATEGORIES_PREFIX, {
    method: "POST",
    body: payload,
    auth: true,
  });
}

export function updatePersonalCategory(
  categoryId: number,
  payload: CategoryUpdatePayload,
): Promise<CategoryItem> {
  return apiRequest<CategoryItem>(`${CATEGORIES_PREFIX}/${categoryId}`, {
    method: "PATCH",
    body: payload,
    auth: true,
  });
}

export function deletePersonalCategory(categoryId: number): Promise<null> {
  return apiRequest<null>(`${CATEGORIES_PREFIX}/${categoryId}`, {
    method: "DELETE",
    auth: true,
  });
}
