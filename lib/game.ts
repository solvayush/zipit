import { addDays, isDateString, todayInTimeZone } from "@/lib/dates";

export const STRIKE_FINE_RUPEES = 20;
export const ZERO_STRIKE_FINE_RUPEES = 20;
export const CHALLENGE_START_DATE = "2026-08-21";

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const DEFAULT_CHALLENGE_WEEKDAY = 5;

export function isChallengeDay(date: string, weekday = DEFAULT_CHALLENGE_WEEKDAY): boolean {
  if (!isDateString(date) || date < CHALLENGE_START_DATE) return false;
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() === weekday;
}

export function canLogStrikeOnDate(
  selectedDate: string,
  today = todayInTimeZone(),
  weekday = DEFAULT_CHALLENGE_WEEKDAY,
): boolean {
  return selectedDate === today && isChallengeDay(today, weekday);
}

export function nextChallengeDay(date: string, weekday = DEFAULT_CHALLENGE_WEEKDAY): string {
  if (date < CHALLENGE_START_DATE) date = CHALLENGE_START_DATE;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  const daysUntilChallenge = (weekday - parsed.getUTCDay() + 7) % 7;
  return addDays(date, daysUntilChallenge);
}

export function fineForStrikes(strikes: number): number {
  return Math.max(0, strikes) * STRIKE_FINE_RUPEES;
}
