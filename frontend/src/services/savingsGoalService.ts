import type {
  ContributeSavingsGoalPayload,
  CreateSavingsGoalPayload,
  GoalStatus,
  SavingsGoalItem,
  UpdateSavingsGoalPayload,
} from "../types/dashboard";
import { apiRequest } from "./api";

const SAVINGS_GOALS_PREFIX = "/api/v1/savings-goals";

export function listSavingsGoals(status?: GoalStatus): Promise<SavingsGoalItem[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<SavingsGoalItem[]>(`${SAVINGS_GOALS_PREFIX}${query}`, {
    method: "GET",
    auth: true,
  });
}

export function createSavingsGoal(payload: CreateSavingsGoalPayload): Promise<SavingsGoalItem> {
  return apiRequest<SavingsGoalItem>(SAVINGS_GOALS_PREFIX, {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export function updateSavingsGoal(
  goalId: number,
  payload: UpdateSavingsGoalPayload,
): Promise<SavingsGoalItem> {
  return apiRequest<SavingsGoalItem>(`${SAVINGS_GOALS_PREFIX}/${goalId}`, {
    method: "PATCH",
    auth: true,
    body: payload,
  });
}

export function contributeToSavingsGoal(
  goalId: number,
  payload: ContributeSavingsGoalPayload,
): Promise<SavingsGoalItem> {
  return apiRequest<SavingsGoalItem>(`${SAVINGS_GOALS_PREFIX}/${goalId}/contribute`, {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export function deleteSavingsGoal(goalId: number): Promise<void> {
  return apiRequest<void>(`${SAVINGS_GOALS_PREFIX}/${goalId}`, {
    method: "DELETE",
    auth: true,
  });
}
