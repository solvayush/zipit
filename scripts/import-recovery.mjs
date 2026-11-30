import fs from "node:fs/promises";
import path from "node:path";
import nextEnv from "@next/env";
import postgres from "postgres";

nextEnv.loadEnvConfig(process.cwd());
const directory = process.argv[2];
if (!directory) throw new Error("Usage: npm run db:import-recovery -- <snapshot directory>");
const read = async (name) => JSON.parse(await fs.readFile(path.join(directory, name), "utf8"));
const { events } = await read("audit.json");
const summary = await read("summary.json");
const reversed = new Set(events.map(event => event.reversal_of).filter(Boolean));
const known = new Map();
for (const event of events) {
  if (event.reversal_of || reversed.has(event.id)) continue;
  const key = event.date + ":" + event.user_id;
  known.set(key, (known.get(key) ?? 0) + 1);
}
const totals = new Map();
const baselines = [];
const seen = new Set();
for (const file of await fs.readdir(path.join(directory, "days"))) {
  const { date, counts } = await read(path.join("days", file));
  for (const { user_id, count, latest_event_id } of counts) {
    const key = date + ":" + user_id;
    if (seen.has(key)) throw new Error("Duplicate daily count: " + key);
    seen.add(key);
    const delta = count - (known.get(key) ?? 0);
    if (!Number.isSafeInteger(delta) || delta < 0) throw new Error("Inconsistent daily count: " + key);
    if (delta) baselines.push({ event_date: date, user_id, count: delta, latest_event_id });
    totals.set(user_id, (totals.get(user_id) ?? 0) + count);
  }
}
for (const key of known.keys()) {
  if (!seen.has(key)) throw new Error("Missing daily count: " + key);
}
for (const { user_id, total } of summary.users) {
  if ((totals.get(user_id) ?? 0) !== total) throw new Error("Summary mismatch: " + user_id);
}
const ids = events.map(event => event.id);
if (new Set(ids).size !== ids.length) throw new Error("Duplicate audit IDs.");
const rows = events.map(event => ({
  id: event.id,
  user_id: event.user_id,
  event_date: event.date,
  reported_by: event.reported_by,
  reported_by_email: event.reported_by_email ?? null,
  created_at: new Date(event.created_at).toISOString(),
  reversal_of: event.reversal_of ?? null,
}));
if (!process.env.DATABASE_URL?.trim()) throw new Error("Set DATABASE_URL before importing.");
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  await sql.begin(async (transaction) => {
    // Keep the snapshot check and insert atomic against application writes and other imports.
    await transaction`lock table public.strike_events, public.recovered_counts in share row exclusive mode`;
    const existingEvents = await transaction`
      select id, user_id, event_date::text, reported_by, reported_by_email, created_at, reversal_of
      from public.strike_events
    `;
    const expectedEvents = new Map(rows.map(row => [row.id, row]));
    for (const stored of existingEvents) {
      const expected = expectedEvents.get(stored.id);
      const normalized = { ...stored, created_at: new Date(stored.created_at).toISOString() };
      if (!expected || Object.keys(expected).some(key => expected[key] !== normalized[key])) {
        throw new Error("Import into a fresh database or resume the same snapshot before accepting live writes.");
      }
    }
    const existingCounts = await transaction`
      select event_date::text, user_id, count, latest_event_id from public.recovered_counts
    `;
    const expectedCounts = new Map(baselines.map(row => [row.event_date + ":" + row.user_id, row]));
    for (const stored of existingCounts) {
      const expected = expectedCounts.get(stored.event_date + ":" + stored.user_id);
      if (!expected || Object.keys(expected).some(key => expected[key] !== stored[key])) {
        throw new Error("The stored historical balances belong to a different snapshot.");
      }
    }
    if (rows.length) {
      await transaction`insert into public.strike_events ${transaction(rows)} on conflict (id) do nothing`;
    }
    if (baselines.length) {
      await transaction`
        insert into public.recovered_counts ${transaction(baselines)}
        on conflict (event_date, user_id) do nothing
      `;
    }
  });
  console.log(`Restored ${events.length} audit events and ${baselines.length} historical daily balances.`);
} finally {
  await sql.end();
}
