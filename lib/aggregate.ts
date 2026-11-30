import { addDays, daysBetween, todayInTimeZone, weekDates } from "@/lib/dates";
import type {
  DailyResponse,
  DailyUserCount,
  StrikeEvent,
  SummaryResponse,
  WeekResponse,
} from "@/lib/types";
import { USERS, type UserId } from "@/lib/users";

export type RecoveredCount = {
  date: string;
  user_id: UserId;
  count: number;
  latest_event_id: string | null;
};

const UNDO_PREFIX = "undo:";

export function getUndoTarget(id: string): string | null {
  if (!id.startsWith(UNDO_PREFIX)) return null;
  const parts = id.split(":");
  return parts.length >= 3 ? parts.slice(1, -1).join(":") : null;
}

export function activeEvents(events: StrikeEvent[]): StrikeEvent[] {
  const reversedIds = new Set<string>();
  for (const event of events) {
    const target = event.reversal_of ?? getUndoTarget(event.id);
    if (target) reversedIds.add(target);
  }
  return events.filter(
    (event) => !event.reversal_of && !event.id.startsWith(UNDO_PREFIX) && !reversedIds.has(event.id),
  );
}

export function aggregateDay(
  events: StrikeEvent[],
  date: string,
  recovered: RecoveredCount[] = [],
): DailyResponse {
  const byUser = new Map<UserId, StrikeEvent[]>();
  for (const event of activeEvents(events)) {
    if (event.date !== date) continue;
    const userEvents = byUser.get(event.user_id) ?? [];
    userEvents.push(event);
    byUser.set(event.user_id, userEvents);
  }

  const counts: DailyUserCount[] = USERS.map((user) => {
    const userEvents = byUser.get(user.id) ?? [];
    let latest: StrikeEvent | undefined;
    for (const event of userEvents) {
      if (!latest || event.created_at > latest.created_at) latest = event;
    }
    const baseline = recovered.find((row) => row.date === date && row.user_id === user.id);
    return {
      user_id: user.id,
      count: userEvents.length + (baseline?.count ?? 0),
      latest_event_id: latest?.id ?? baseline?.latest_event_id ?? null,
    };
  });

  return { date, counts };
}

export function aggregateWeek(
  events: StrikeEvent[],
  start: string,
  recovered: RecoveredCount[] = [],
): WeekResponse {
  const dates = weekDates(start);
  const dateSet = new Set(dates);
  const counts = new Map<string, number>();

  for (const event of activeEvents(events)) {
    if (!dateSet.has(event.date)) continue;
    const key = `${event.user_id}:${event.date}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  for (const row of recovered) {
    if (!dateSet.has(row.date)) continue;
    const key = `${row.user_id}:${row.date}`;
    counts.set(key, (counts.get(key) ?? 0) + row.count);
  }

  return {
    start,
    dates,
    users: USERS.map((user) => {
      const days = Object.fromEntries(
        dates.map((date) => [date, counts.get(`${user.id}:${date}`) ?? 0]),
      );
      return {
        user_id: user.id,
        days,
        total: Object.values(days).reduce((sum, count) => sum + count, 0),
      };
    }),
  };
}

export function aggregateSummary(
  events: StrikeEvent[],
  through = todayInTimeZone(),
  recovered: RecoveredCount[] = [],
): SummaryResponse {
  const active = activeEvents(events).filter((event) => event.date <= through);
  const recoveredThrough = recovered.filter((row) => row.date <= through && row.count > 0);
  const configuredStart = process.env.CHALLENGE_START_DATE;
  const earliestEvent = active.reduce<string | null>(
    (earliest, event) => (!earliest || event.date < earliest ? event.date : earliest),
    null,
  );
  const earliestRecovered = recoveredThrough.reduce<string | null>(
    (earliest, row) => (!earliest || row.date < earliest ? row.date : earliest),
    null,
  );
  const earliest = [earliestEvent, earliestRecovered].filter((date) => date !== null).sort()[0] ?? null;
  const challengeStart = configuredStart || earliest;

  return {
    challenge_start: challengeStart,
    through,
    users: USERS.map((user) => {
      const userRecovered = recoveredThrough.filter((row) => row.user_id === user.id);
      const datesWithStrikes = new Set(
        active
          .filter((event) => event.user_id === user.id)
          .map((event) => event.date)
          .concat(userRecovered.map((row) => row.date)),
      );
      const total = active.filter((event) => event.user_id === user.id).length
        + userRecovered.reduce((sum, row) => sum + row.count, 0);

      let cleanestStreak = 0;
      let currentStreak = 0;
      if (challengeStart && challengeStart <= through) {
        const dayCount = daysBetween(challengeStart, through) + 1;
        for (let offset = 0; offset < dayCount; offset += 1) {
          const date = addDays(challengeStart, offset);
          if (datesWithStrikes.has(date)) {
            currentStreak = 0;
          } else {
            currentStreak += 1;
            cleanestStreak = Math.max(cleanestStreak, currentStreak);
          }
        }
      }

      return { user_id: user.id, total, cleanest_streak: cleanestStreak };
    }),
  };
}
