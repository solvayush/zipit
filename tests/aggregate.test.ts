import { beforeEach, describe, expect, it } from "vitest";

import { activeEvents, aggregateDay, aggregateSummary, aggregateWeek } from "@/lib/aggregate";
import type { StrikeEvent } from "@/lib/types";

function event(
  id: string,
  userId: StrikeEvent["user_id"],
  date: string,
  createdAt = `${date}T10:00:00.000Z`,
): StrikeEvent {
  return { id, user_id: userId, date, reported_by: "rishabh", created_at: createdAt };
}

beforeEach(() => {
  delete process.env.CHALLENGE_START_DATE;
});

describe("strike aggregation", () => {
  it("counts active events and exposes the latest strike for undo", () => {
    const events = [
      event("one", "akash", "2026-08-21", "2026-08-21T09:00:00.000Z"),
      event("two", "akash", "2026-08-21", "2026-08-21T10:00:00.000Z"),
      event("three", "ayush", "2026-08-21"),
    ];

    const day = aggregateDay(events, "2026-08-21");
    expect(day.counts.find((row) => row.user_id === "akash")).toEqual({
      user_id: "akash",
      count: 2,
      latest_event_id: "two",
    });
    expect(day.counts.find((row) => row.user_id === "rishabh")?.count).toBe(0);
  });

  it("keeps reversal rows but removes their targets from active counts", () => {
    const strike = event("target", "akash", "2026-08-21");
    const undo = event("undo:target:reversal", "akash", "2026-08-21");

    expect(activeEvents([strike, undo])).toEqual([]);
    expect(aggregateDay([strike, undo], "2026-08-21").counts[0].count).toBe(0);
  });

  it("builds a Monday-to-Sunday week with totals", () => {
    const events = [
      event("mon", "hari", "2026-08-17"),
      event("sun", "hari", "2026-08-23"),
      event("outside", "hari", "2026-08-24"),
    ];
    const week = aggregateWeek(events, "2026-08-17");
    const hari = week.users.find((row) => row.user_id === "hari");

    expect(week.dates).toEqual([
      "2026-08-17", "2026-08-18", "2026-08-19", "2026-08-20",
      "2026-08-21", "2026-08-22", "2026-08-23",
    ]);
    expect(hari?.total).toBe(2);
  });

  it("calculates all-time totals and longest zero-strike streaks", () => {
    process.env.CHALLENGE_START_DATE = "2026-01-01";
    const summary = aggregateSummary([
      event("first", "akash", "2026-01-01"),
      event("second", "akash", "2026-01-04"),
    ], "2026-01-05");

    expect(summary.users.find((row) => row.user_id === "akash")).toEqual({
      user_id: "akash",
      total: 2,
      cleanest_streak: 2,
    });
    expect(summary.users.find((row) => row.user_id === "rishabh")?.cleanest_streak).toBe(5);
  });
});

describe("recovered scoreboard counts", () => {
  const recovered = [
    { date: "2026-08-21", user_id: "akash" as const, count: 4, latest_event_id: "missing" },
    { date: "2026-08-28", user_id: "akash" as const, count: 2, latest_event_id: null },
  ];

  it("adds missing counts and prefers an available latest event", () => {
    const available = [event("available", "akash", "2026-08-21")];
    expect(aggregateDay(available, "2026-08-21", recovered).counts[0]).toEqual({
      user_id: "akash", count: 5, latest_event_id: "available",
    });
    expect(aggregateDay([], "2026-08-21", recovered).counts[0]).toEqual({
      user_id: "akash", count: 4, latest_event_id: "missing",
    });
  });

  it("includes recovered days in weekly totals and summary streaks through the requested day", () => {
    expect(aggregateWeek([], "2026-08-17", recovered).users[0].total).toBe(4);
    const summary = aggregateSummary([], "2026-08-24", recovered);
    expect(summary.challenge_start).toBe("2026-08-21");
    expect(summary.users[0]).toEqual({ user_id: "akash", total: 4, cleanest_streak: 3 });
  });

  it("keeps recovered counts when an available event is reversed", () => {
    const strike = event("available", "akash", "2026-08-21");
    const undo = { ...event("undo:available:one", "akash", "2026-08-21"), reversal_of: "available" };
    expect(aggregateDay([strike, undo], "2026-08-21", recovered).counts[0].count).toBe(4);
    expect(activeEvents([strike, undo])).toEqual([]);
  });
});
