import { describe, expect, it } from "vitest";

import { addDays, isDateString, mondayOf, weekDates } from "@/lib/dates";

describe("date helpers", () => {
  it("validates calendar dates", () => {
    expect(isDateString("2026-02-28")).toBe(true);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("21-08-2026")).toBe(false);
  });

  it("crosses month boundaries without local-time drift", () => {
    expect(addDays("2026-08-31", 1)).toBe("2026-09-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("finds Monday and returns seven dates", () => {
    expect(mondayOf("2026-08-23")).toBe("2026-08-17");
    expect(weekDates("2026-08-17")).toHaveLength(7);
  });
});
