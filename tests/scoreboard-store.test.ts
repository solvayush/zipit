import { beforeEach, describe, expect, it } from "vitest";

import type { DailyResponse } from "@/lib/types";
import { useScoreboardStore } from "@/stores/scoreboard";

const day: DailyResponse = {
  date: "2026-08-21",
  counts: [
    { user_id: "akash", count: 2, latest_event_id: "a" },
    { user_id: "ayush", count: 1, latest_event_id: "b" },
    { user_id: "rishabh", count: 0, latest_event_id: null },
  ],
};

beforeEach(() => {
  useScoreboardStore.setState({ days: {} });
});

describe("optimistic scoreboard cache", () => {
  it("updates only the tapped person and keeps card positions stable", () => {
    const store = useScoreboardStore.getState();
    store.putDay(day, { resetOrder: true });
    const originalOrder = useScoreboardStore.getState().days[day.date].order;

    useScoreboardStore.getState().updateUser(day.date, "ayush", (count) => ({
      ...count,
      count: count.count + 1,
      latest_event_id: "pending-ayush",
    }));

    const updated = useScoreboardStore.getState().days[day.date];
    expect(updated.order).toEqual(originalOrder);
    expect(updated.data.counts.find((row) => row.user_id === "akash")?.count).toBe(2);
    expect(updated.data.counts.find((row) => row.user_id === "ayush")?.count).toBe(2);
  });
});
