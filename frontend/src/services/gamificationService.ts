import type {
  BadgeProgressItem,
  ChallengeCreatePayload,
  ChallengeFilterTag,
  ChallengeItem,
  ChallengeUpdatePayload,
  GamificationOverview,
  ManagedChallengeDetail,
  ManagedChallengeItem,
  ManagedChallengeStatus,
  ModeratorChallengesOverview,
  PointsHistoryResponse,
  UserChallengeItem,
} from "../types/gamification";
import { apiRequest } from "./api";

const GAMIFICATION_PREFIX = "/api/v1/gamification";
const CHALLENGES_PREFIX = "/api/v1/challenges";

export function getGamificationOverview(): Promise<GamificationOverview> {
  return apiRequest<GamificationOverview>(`${GAMIFICATION_PREFIX}/overview`, {
    method: "GET",
    auth: true,
  });
}

export function getModeratorChallengesOverview(
  status?: ManagedChallengeStatus,
): Promise<ModeratorChallengesOverview> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<ModeratorChallengesOverview>(`${CHALLENGES_PREFIX}/manage${query}`, {
    method: "GET",
    auth: true,
  });
}

export function getManagedChallengeDetail(challengeId: number): Promise<ManagedChallengeDetail> {
  return apiRequest<ManagedChallengeDetail>(`${CHALLENGES_PREFIX}/${challengeId}/manage`, {
    method: "GET",
    auth: true,
  });
}

export function listChallenges(filter?: ChallengeFilterTag): Promise<ChallengeItem[]> {
  const query = filter ? `?filter=${encodeURIComponent(filter)}` : "";
  return apiRequest<ChallengeItem[]>(`${CHALLENGES_PREFIX}${query}`, {
    method: "GET",
    auth: true,
  });
}

export function createChallenge(payload: ChallengeCreatePayload): Promise<ChallengeItem> {
  return apiRequest<ChallengeItem>(CHALLENGES_PREFIX, {
    method: "POST",
    auth: true,
    body: payload,
  });
}

export function updateChallenge(
  challengeId: number,
  payload: ChallengeUpdatePayload,
): Promise<ManagedChallengeItem> {
  return apiRequest<ManagedChallengeItem>(`${CHALLENGES_PREFIX}/${challengeId}`, {
    method: "PATCH",
    auth: true,
    body: payload,
  });
}

export function endChallengeEarly(challengeId: number): Promise<ManagedChallengeItem> {
  return apiRequest<ManagedChallengeItem>(`${CHALLENGES_PREFIX}/${challengeId}/end`, {
    method: "POST",
    auth: true,
  });
}

export function deleteChallenge(challengeId: number): Promise<void> {
  return apiRequest<void>(`${CHALLENGES_PREFIX}/${challengeId}`, {
    method: "DELETE",
    auth: true,
  });
}

export function joinChallenge(challengeId: number): Promise<UserChallengeItem> {
  return apiRequest<UserChallengeItem>(`${CHALLENGES_PREFIX}/${challengeId}/join`, {
    method: "POST",
    auth: true,
  });
}

export function getGamificationBadges(): Promise<BadgeProgressItem[]> {
  return apiRequest<BadgeProgressItem[]>(`${GAMIFICATION_PREFIX}/badges`, {
    method: "GET",
    auth: true,
  });
}

export function getGamificationPoints(limit = 50, offset = 0): Promise<PointsHistoryResponse> {
  const query = `?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`;
  return apiRequest<PointsHistoryResponse>(`${GAMIFICATION_PREFIX}/points${query}`, {
    method: "GET",
    auth: true,
  });
}
