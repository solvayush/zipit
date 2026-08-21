import { addDays, isDateString, todayInTimeZone } from "@/lib/dates";

export const STRIKE_FINE_RUPEES = 20;
export const CHALLENGE_START_DATE = "2026-08-21";

export function isChallengeFriday(date: string): boolean {
  if (!isDateString(date) || date < CHALLENGE_START_DATE) return false;
  return new Date(`${date}T00:00:00.000Z`).getUTCDay() === 5;
}

export function canLogStrikeOnDate(
  selectedDate: string,
  today = todayInTimeZone(),
): boolean {
  return selectedDate === today && isChallengeFriday(today);
}

export function nextChallengeFriday(date: string): string {
  if (date < CHALLENGE_START_DATE) return CHALLENGE_START_DATE;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  const daysUntilFriday = (5 - parsed.getUTCDay() + 7) % 7;
  return addDays(date, daysUntilFriday);
}

export function fineForStrikes(strikes: number): number {
  return Math.max(0, strikes) * STRIKE_FINE_RUPEES;
}
