import { describe, expect, it } from "vitest";

import {
  canLogStrikeOnDate,
  fineForStrikes,
  isChallengeDay,
  nextChallengeDay,
} from "@/lib/game";

describe("Friday Fine rules", () => {
  it("charges ₹20 per strike", () => {
    expect(fineForStrikes(0)).toBe(0);
    expect(fineForStrikes(3)).toBe(60);
  });

  it("recognizes challenge Fridays starting on 21 August 2026", () => {
    expect(isChallengeDay("2026-08-14")).toBe(false);
    expect(isChallengeDay("2026-08-21")).toBe(true);
    expect(isChallengeDay("2026-08-28")).toBe(true);
    expect(isChallengeDay("2026-08-27")).toBe(false);
  });

  it("allows mutations only for the current challenge Friday", () => {
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-21")).toBe(true);
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-22")).toBe(false);
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-28")).toBe(false);
  });

  it("finds the next jar-opening Friday", () => {
    expect(nextChallengeDay("2026-08-20")).toBe("2026-08-21");
    expect(nextChallengeDay("2026-08-22")).toBe("2026-08-28");
  });
});

describe("configurable challenge weekday", () => {
  it("opens on Monday and keeps historical Friday actions closed", () => {
    expect(isChallengeDay("2026-11-30", 1)).toBe(true);
    expect(canLogStrikeOnDate("2026-11-30", "2026-11-30", 1)).toBe(true);
    expect(canLogStrikeOnDate("2026-11-27", "2026-11-30", 1)).toBe(false);
    expect(isChallengeDay("2026-11-27", 1)).toBe(false);
    expect(nextChallengeDay("2026-11-29", 1)).toBe("2026-11-30");
  });

  it("finds the selected day after the challenge start", () => {
    expect(nextChallengeDay("2026-08-19", 0)).toBe("2026-08-23");
    expect(nextChallengeDay("2026-11-30", 1)).toBe("2026-11-30");
  });
});
