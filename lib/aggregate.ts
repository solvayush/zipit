import { addDays, daysBetween, todayInTimeZone, weekDates } from "@/lib/dates";
import type {
  DailyResponse,
  DailyUserCount,
  StrikeEvent,
  SummaryResponse,
  WeekResponse,
} from "@/lib/types";
import { USERS, type UserId } from "@/lib/users";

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

export function aggregateDay(events: StrikeEvent[], date: string): DailyResponse {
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
    return {
      user_id: user.id,
      count: userEvents.length,
      latest_event_id: latest?.id ?? null,
    };
  });

  return { date, counts };
}

export function aggregateWeek(events: StrikeEvent[], start: string): WeekResponse {
  const dates = weekDates(start);
  const dateSet = new Set(dates);
  const counts = new Map<string, number>();

  for (const event of activeEvents(events)) {
    if (!dateSet.has(event.date)) continue;
    const key = `${event.user_id}:${event.date}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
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
): SummaryResponse {
  const active = activeEvents(events).filter((event) => event.date <= through);
  const configuredStart = process.env.CHALLENGE_START_DATE;
  const earliestEvent = active.reduce<string | null>(
    (earliest, event) => (!earliest || event.date < earliest ? event.date : earliest),
    null,
  );
  const challengeStart = configuredStart || earliestEvent;

  return {
    challenge_start: challengeStart,
    through,
    users: USERS.map((user) => {
      const datesWithStrikes = new Set(
        active
          .filter((event) => event.user_id === user.id)
          .map((event) => event.date),
      );
      const total = datesWithStrikes.size
        ? active.filter((event) => event.user_id === user.id).length
        : 0;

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
