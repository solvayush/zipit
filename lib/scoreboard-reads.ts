import "server-only";

import { aggregateDay, aggregateSummary, aggregateWeek, type RecoveredCount } from "@/lib/aggregate";
import { getDatabase } from "@/lib/db";
import { readEvents } from "@/lib/events";

async function readScoreboardData() {
  const [events, recovered] = await Promise.all([
    readEvents(),
    getDatabase()<RecoveredCount[]>`
      select event_date::text as date, user_id, count, latest_event_id
      from public.recovered_counts
    `,
  ]);
  return { events, recovered };
}

export async function readDay(date: string) {
  const { events, recovered } = await readScoreboardData();
  return aggregateDay(events, date, recovered);
}

export async function readWeek(start: string) {
  const { events, recovered } = await readScoreboardData();
  return aggregateWeek(events, start, recovered);
}

export async function readSummary() {
  const { events, recovered } = await readScoreboardData();
  return aggregateSummary(events, undefined, recovered);
}
