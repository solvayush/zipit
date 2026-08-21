import { describe, expect, it } from "vitest";

import {
  canLogStrikeOnDate,
  fineForStrikes,
  isChallengeFriday,
  nextChallengeFriday,
} from "@/lib/game";

describe("Friday Fine rules", () => {
  it("charges ₹20 per strike", () => {
    expect(fineForStrikes(0)).toBe(0);
    expect(fineForStrikes(3)).toBe(60);
  });

  it("recognizes challenge Fridays starting on 21 August 2026", () => {
    expect(isChallengeFriday("2026-08-14")).toBe(false);
    expect(isChallengeFriday("2026-08-21")).toBe(true);
    expect(isChallengeFriday("2026-08-28")).toBe(true);
    expect(isChallengeFriday("2026-08-27")).toBe(false);
  });

  it("allows mutations only for the current challenge Friday", () => {
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-21")).toBe(true);
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-22")).toBe(false);
    expect(canLogStrikeOnDate("2026-08-21", "2026-08-28")).toBe(false);
  });

  it("finds the next jar-opening Friday", () => {
    expect(nextChallengeFriday("2026-08-20")).toBe("2026-08-21");
    expect(nextChallengeFriday("2026-08-22")).toBe("2026-08-28");
  });
});
