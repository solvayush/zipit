import "server-only";

import { randomUUID } from "node:crypto";
import { asc, desc } from "drizzle-orm";

import { strikeEvents, type StrikeEventRow } from "@/db/schema";
import { getDatabase, getSqlClient } from "@/lib/db";
import type { StrikeEvent } from "@/lib/types";
import { isUserId } from "@/lib/users";

function toEvent(row: StrikeEventRow): StrikeEvent {
  if (!isUserId(row.userId)) {
    throw new Error(`Stored strike has an unknown user_id: ${row.userId}`);
  }

  return {
    id: row.id,
    user_id: row.userId,
    date: row.eventDate,
    reported_by: row.reportedBy,
    reported_by_email: row.reportedByEmail,
    created_at: row.createdAt,
    reversal_of: row.reversalOf,
  };
}

export async function readEvents(): Promise<StrikeEvent[]> {
  const rows = await getDatabase()
    .select()
    .from(strikeEvents)
    .orderBy(asc(strikeEvents.createdAt));
  return rows.map(toEvent);
}

export async function readAuditEvents(limit = 200): Promise<StrikeEvent[]> {
  const rows = await getDatabase()
    .select()
    .from(strikeEvents)
    .orderBy(desc(strikeEvents.createdAt))
    .limit(Math.min(Math.max(limit, 1), 200));
  return rows.map(toEvent);
}

export function createStrikeEvent(input: {
  userId: StrikeEvent["user_id"];
  date: string;
  reportedBy: string;
  reportedByEmail: string;
}): StrikeEvent {
  return {
    id: randomUUID(),
    user_id: input.userId,
    date: input.date,
    reported_by: input.reportedBy,
    reported_by_email: input.reportedByEmail,
    created_at: new Date().toISOString(),
    reversal_of: null,
  };
}

export async function appendEvent(event: StrikeEvent): Promise<void> {
  await getDatabase().insert(strikeEvents).values({
    id: event.id,
    userId: event.user_id,
    eventDate: event.date,
    reportedBy: event.reported_by,
    reportedByEmail: event.reported_by_email ?? null,
    createdAt: event.created_at,
    reversalOf: event.reversal_of ?? null,
  });
}

type RawStrikeEvent = {
  id: string;
  user_id: string;
  event_date: string;
  reported_by: string;
  reported_by_email: string | null;
  created_at: string;
  reversal_of: string | null;
};

export async function createUndoEvent(input: {
  targetId: string;
  actionDate: string;
  reportedBy: string;
  reportedByEmail: string;
}): Promise<StrikeEvent | null> {
  const undoId = `undo:${input.targetId}:${randomUUID()}`;
  const sql = getSqlClient();
  const rows = await sql`
    insert into strike_events (
      id, user_id, event_date, reported_by, reported_by_email, created_at, reversal_of
    )
    select
      ${undoId}, target.user_id, target.event_date, ${input.reportedBy},
      ${input.reportedByEmail}, now(), target.id
    from strike_events as target
    where target.id = ${input.targetId}
      and target.event_date = ${input.actionDate}
      and target.reversal_of is null
      and not exists (
        select 1 from strike_events as reversal where reversal.reversal_of = target.id
      )
    on conflict do nothing
    returning id, user_id, event_date, reported_by, reported_by_email, created_at, reversal_of
  ` as unknown as RawStrikeEvent[];

  const row = rows[0];
  if (!row || !isUserId(row.user_id)) return null;
  return {
    id: row.id,
    user_id: row.user_id,
    date: row.event_date,
    reported_by: row.reported_by,
    reported_by_email: row.reported_by_email,
    created_at: new Date(row.created_at).toISOString(),
    reversal_of: row.reversal_of,
  };
}
