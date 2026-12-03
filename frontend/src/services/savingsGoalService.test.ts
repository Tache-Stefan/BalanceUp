import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearToken, setToken } from "../utils/tokenStorage";
import {
  contributeToSavingsGoal,
  createSavingsGoal,
  deleteSavingsGoal,
  listSavingsGoals,
  updateSavingsGoal,
} from "./savingsGoalService";

describe("savingsGoalService", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setToken("jwt-goals-token");
  });

  afterEach(() => {
    clearToken();
    vi.unstubAllGlobals();
  });

  it("lists savings goals with optional status filter", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    vi.stubGlobal("fetch", fetchMock);

    await listSavingsGoals();
    await listSavingsGoals("active");

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "http://localhost:8000/api/v1/savings-goals",
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ Authorization: "Bearer jwt-goals-token" }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "http://localhost:8000/api/v1/savings-goals?status=active",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("creates a savings goal via POST /api/v1/savings-goals", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ id: 4, name: "Emergency Fund", status: "active" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const created = await createSavingsGoal({
      name: "Emergency Fund",
      target_amount: "1000.00",
      saved_amount: "150.00",
      deadline: "2027-06-01",
    });

    expect(created.id).toBe(4);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/savings-goals",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "Emergency Fund",
          target_amount: "1000.00",
          saved_amount: "150.00",
          deadline: "2027-06-01",
        }),
      }),
    );
  });

  it("updates a savings goal via PATCH /api/v1/savings-goals/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 4, name: "Updated Fund", target_amount: "1200.00" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await updateSavingsGoal(4, { name: "Updated Fund", target_amount: "1200.00" });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/savings-goals/4",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ name: "Updated Fund", target_amount: "1200.00" }),
      }),
    );
  });

  it("contributes funds via POST /api/v1/savings-goals/:id/contribute", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 4, saved_amount: "1000.00", status: "achieved" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const updated = await contributeToSavingsGoal(4, { amount: "250.00" });

    expect(updated.status).toBe("achieved");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/savings-goals/4/contribute",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ amount: "250.00" }),
      }),
    );
  });

  it("deletes a savings goal via DELETE /api/v1/savings-goals/:id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      text: async () => "",
    });
    vi.stubGlobal("fetch", fetchMock);

    await deleteSavingsGoal(4);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/api/v1/savings-goals/4",
      expect.objectContaining({ method: "DELETE" }),
    );
  });
});
