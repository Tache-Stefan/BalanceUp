import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setToken } from "../utils/tokenStorage";
import {
  createChallenge,
  deleteChallenge,
  endChallengeEarly,
  getGamificationBadges,
  getGamificationOverview,
  getGamificationPoints,
  getManagedChallengeDetail,
  getModeratorChallengesOverview,
  joinChallenge,
  listChallenges,
  updateChallenge,
} from "./gamificationService";

describe("gamificationService", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setToken("jwt-gamif-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches gamification overview with bearer auth", async () => {
    const mockOverview = { total_points: 240, current_streak_days: 5 };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(mockOverview),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getGamificationOverview();

    expect(result).toEqual(mockOverview);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/gamification/overview",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: "Bearer jwt-gamif-token",
        }),
      }),
    );
  });

  it("lists challenges with optional filter query param", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await listChallenges("weekly");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges?filter=weekly",
      expect.objectContaining({ method: "GET" }),
    );

    await listChallenges();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("creates a challenge via POST /api/v1/challenges", async () => {
    const payload = {
      title: "Zero-Impulse Week",
      description: "Avoid non-essential shopping for 7 days.",
      category_id: 10,
      max_amount: "0.00",
      duration_days: 7,
      available_from: "2026-12-01",
      available_until: "2026-12-31",
      points_reward: 20,
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: 12, ...payload }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const created = await createChallenge(payload);

    expect(created.id).toBe(12);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify(payload),
      }),
    );
  });

  it("joins a challenge via POST /api/v1/challenges/:id/join", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: 99, challenge_id: 12, status: "active" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const participation = await joinChallenge(12);

    expect(participation.challenge_id).toBe(12);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/12/join",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("fetches badges and points history", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getGamificationBadges();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/gamification/badges",
      expect.objectContaining({ method: "GET" }),
    );

    await getGamificationPoints(25, 0);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/gamification/points?limit=25&offset=0",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("supports moderator challenge management endpoints", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ summary: {}, challenges: [], id: 7 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await getModeratorChallengesOverview();
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/manage",
      expect.objectContaining({ method: "GET" }),
    );

    await getModeratorChallengesOverview("active");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/manage?status=active",
      expect.objectContaining({ method: "GET" }),
    );

    await getManagedChallengeDetail(7);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/7/manage",
      expect.objectContaining({ method: "GET" }),
    );

    await updateChallenge(7, { title: "Updated Title", points_reward: 40 });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/7",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ title: "Updated Title", points_reward: 40 }),
      }),
    );

    await endChallengeEarly(7);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/7/end",
      expect.objectContaining({ method: "POST" }),
    );

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 204,
      text: async () => "",
    });
    await deleteChallenge(7);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/challenges/7",
      expect.objectContaining({ method: "DELETE" }),
    );
  });
});
