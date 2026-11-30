import { describe, expect, it } from "vitest";
import { aggregateDay, aggregateSummary, aggregateWeek } from "@/lib/aggregate";
import { applyDailyFine, applySummaryFines, applyWeeklyFines, closedChallengeDates } from "@/lib/zero-strike-fines";

describe("end-of-day zero-strike charge", () => {
  const schedule = [{ effective_date: "2026-11-30", challenge_weekday: 5 }];
  it("begins on activation, closes at next local date, and preserves schedule history", () => {
    expect(closedChallengeDates(schedule, "2026-12-04")).toEqual([]);
    expect(closedChallengeDates(schedule, "2026-12-05")).toEqual(["2026-12-04"]);
    expect(closedChallengeDates([...schedule, { effective_date: "2026-12-07", challenge_weekday: 1 }], "2026-12-12")).toEqual(["2026-12-04", "2026-12-07"]);
  });
  it("charges zero-strike users consistently without altering scores or streaks", () => {
    const dates = ["2026-12-04"];
    const recovered = [{ date: dates[0], user_id: "ayush" as const, count: 1, latest_event_id: null }];
    const day = applyDailyFine(aggregateDay([], dates[0], recovered), dates);
    expect(day.counts.find(row => row.user_id === "ayush")?.automatic_fine).toBe(0);
    expect(day.counts.find(row => row.user_id === "akash")).toMatchObject({ count: 0, automatic_fine: 20 });
    expect(applyWeeklyFines(aggregateWeek([], "2026-11-30", recovered), dates).users[0].automatic_fines?.[dates[0]]).toBe(20);
    const summary = aggregateSummary([], "2026-12-05", recovered);
    const charged = applySummaryFines(summary, [day]);
    expect(charged.users[0]).toEqual({ ...summary.users[0], automatic_fine: 20 });
    expect(applyDailyFine(aggregateDay([], dates[0]), []).counts[0].automatic_fine).toBe(0);
  });
});
