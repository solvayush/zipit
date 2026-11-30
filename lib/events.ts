import "server-only";

import { randomUUID } from "node:crypto";

import { getDatabase } from "@/lib/db";
import type { StrikeEvent } from "@/lib/types";
import { isUserId } from "@/lib/users";

type EventRow = Omit<StrikeEvent, "created_at"> & { created_at: Date | string };

function toEvent(row: EventRow): StrikeEvent {
  if (!isUserId(row.user_id)) {
    throw new Error(`Stored strike has an unknown user_id: ${row.user_id}`);
  }
  return {
    id: row.id,
    user_id: row.user_id,
    date: row.date,
    reported_by: row.reported_by,
    reported_by_email: row.reported_by_email ?? null,
    created_at: new Date(row.created_at).toISOString(),
    reversal_of: row.reversal_of ?? null,
  };
}

export async function readEvents(): Promise<StrikeEvent[]> {
  const rows = await getDatabase()<EventRow[]>`
    select id, user_id, event_date::text as date, reported_by, reported_by_email,
      created_at, reversal_of
    from public.strike_events order by created_at, id
  `;
  return rows.map(toEvent);
}

export async function readAuditEvents(limit = 200): Promise<StrikeEvent[]> {
  const rows = await getDatabase()<EventRow[]>`
    select id, user_id, event_date::text as date, reported_by, reported_by_email,
      created_at, reversal_of
    from public.strike_events order by created_at desc, id desc
    limit ${Math.min(Math.max(limit, 1), 200)}
  `;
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
  await getDatabase()`
    insert into public.strike_events
      (id, user_id, event_date, reported_by, reported_by_email, created_at, reversal_of)
    values (${event.id}, ${event.user_id}, ${event.date}, ${event.reported_by},
      ${event.reported_by_email ?? null}, ${event.created_at}, ${event.reversal_of ?? null})
  `;
}

export async function createUndoEvent(input: {
  targetId: string;
  actionDate: string;
  reportedBy: string;
  reportedByEmail: string;
}): Promise<StrikeEvent | null> {
  // The partial unique index chooses one winner for concurrent reversals.
  const rows = await getDatabase()<EventRow[]>`
    insert into public.strike_events
      (id, user_id, event_date, reported_by, reported_by_email, reversal_of)
    select ${`undo:${input.targetId}:${randomUUID()}`}, target.user_id, target.event_date,
      ${input.reportedBy}, ${input.reportedByEmail}, target.id
    from public.strike_events target
    where target.id = ${input.targetId} and target.event_date = ${input.actionDate}
      and target.reversal_of is null
      and not exists (select 1 from public.strike_events reversal where reversal.reversal_of = target.id)
    on conflict do nothing
    returning id, user_id, event_date::text as date, reported_by, reported_by_email,
      created_at, reversal_of
  `;
  return rows[0] ? toEvent(rows[0]) : null;
}
