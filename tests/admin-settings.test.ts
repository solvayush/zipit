import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getReporterAccess, saveChallengeWeekday } = vi.hoisted(() => ({
  getReporterAccess: vi.fn(),
  saveChallengeWeekday: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getReporterAccess }));
vi.mock("@/lib/settings", () => ({ saveChallengeWeekday }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: () => null }));

import { PUT } from "@/app/api/admin/settings/route";

function request(weekday: unknown, origin = "https://zipmymouth.vercel.app") {
  return new NextRequest("https://zipmymouth.vercel.app/api/admin/settings", {
    method: "PUT",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ challengeWeekday: weekday }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getReporterAccess.mockResolvedValue({ authenticated: true, admin: true, email: "owner@example.com" });
});

describe("admin challenge settings", () => {
  it("rejects an approved reporter who is not the owner", async () => {
    getReporterAccess.mockResolvedValue({ authenticated: true, allowed: true, admin: false, email: "reporter@example.com" });
    expect((await PUT(request(1))).status).toBe(403);
    expect(saveChallengeWeekday).not.toHaveBeenCalled();
  });

  it("requires a signed-in owner", async () => {
    getReporterAccess.mockResolvedValue({ authenticated: false, admin: false, email: null });
    expect((await PUT(request(1))).status).toBe(401);
    expect(saveChallengeWeekday).not.toHaveBeenCalled();
  });

  it("rejects requests from another origin", async () => {
    expect((await PUT(request(1, "https://other.example"))).status).toBe(403);
    expect(saveChallengeWeekday).not.toHaveBeenCalled();
  });

  it("rejects weekdays outside the supported range", async () => {
    expect((await PUT(request(7))).status).toBe(400);
    expect((await PUT(request(1.5))).status).toBe(400);
    expect(saveChallengeWeekday).not.toHaveBeenCalled();
  });

  it("saves the owner selection with the owner identity", async () => {
    const response = await PUT(request(0));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ challengeWeekday: 0 });
    expect(saveChallengeWeekday).toHaveBeenCalledWith(0, "owner@example.com");
  });
});
