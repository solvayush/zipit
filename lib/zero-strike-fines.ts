import { ZERO_STRIKE_FINE_RUPEES } from "@/lib/game";
import { addDays, todayInTimeZone } from "@/lib/dates";
import type { DailyResponse, SummaryResponse, WeekResponse } from "@/lib/types";

export type ChallengeSchedule = { effective_date: string; challenge_weekday: number };

export function closedChallengeDates(schedule: ChallengeSchedule[], today = todayInTimeZone()): string[] {
  const ordered = [...schedule].sort((a, b) => a.effective_date.localeCompare(b.effective_date));
  const dates: string[] = [];
  for (let index = 0; index < ordered.length; index++) {
    const rule = ordered[index];
    const until = ordered[index + 1]?.effective_date ?? today;
    for (let date = rule.effective_date; date < until && date < today; date = addDays(date, 1)) {
      if (new Date(date + "T00:00:00Z").getUTCDay() === rule.challenge_weekday) dates.push(date);
    }
  }
  return dates;
}

export function applyDailyFine(day: DailyResponse, closedDates: string[]): DailyResponse {
  return { ...day, counts: day.counts.map(row => ({
    ...row, automatic_fine: closedDates.includes(day.date) && row.count === 0 ? ZERO_STRIKE_FINE_RUPEES : 0,
  })) };
}

export function applyWeeklyFines(week: WeekResponse, closedDates: string[]): WeekResponse {
  return { ...week, users: week.users.map(row => ({
    ...row, automatic_fines: Object.fromEntries(week.dates.map(date =>
      [date, closedDates.includes(date) && row.days[date] === 0 ? ZERO_STRIKE_FINE_RUPEES : 0])),
  })) };
}

export function applySummaryFines(summary: SummaryResponse, days: DailyResponse[]): SummaryResponse {
  return { ...summary, users: summary.users.map(row => ({
    ...row, automatic_fine: days.reduce((sum, day) =>
      sum + (day.counts.find(count => count.user_id === row.user_id)?.automatic_fine ?? 0), 0),
  })) };
}
