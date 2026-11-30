import "server-only";

import { aggregateDay, aggregateSummary, aggregateWeek, type RecoveredCount } from "@/lib/aggregate";
import { getDatabase } from "@/lib/db";
import { readEvents } from "@/lib/events";

import { applyDailyFine, applyWeeklyFines, applySummaryFines, closedChallengeDates, type ChallengeSchedule } from "@/lib/zero-strike-fines";

async function readScoreboardData() {
  const [events, recovered, schedule] = await Promise.all([
    readEvents(),
    getDatabase()<RecoveredCount[]>`
      select event_date::text as date, user_id, count, latest_event_id
      from public.recovered_counts
    `,
    getDatabase()<ChallengeSchedule[]>`select effective_date::text, challenge_weekday from public.challenge_schedule order by effective_date`,
  ]);
  return { events, recovered, closedDates: closedChallengeDates(schedule) };
}

export async function readDay(date: string) {
  const { events, recovered, closedDates } = await readScoreboardData();
  return applyDailyFine(aggregateDay(events, date, recovered), closedDates);
}

export async function readWeek(start: string) {
  const { events, recovered, closedDates } = await readScoreboardData();
  return applyWeeklyFines(aggregateWeek(events, start, recovered), closedDates);
}

export async function readSummary() {
  const { events, recovered, closedDates } = await readScoreboardData();
  return applySummaryFines(aggregateSummary(events, undefined, recovered),
    closedDates.map(date => applyDailyFine(aggregateDay(events, date, recovered), closedDates)));
}
