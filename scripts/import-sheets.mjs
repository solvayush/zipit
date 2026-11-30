import nextEnv from "@next/env";
import postgres from "postgres";
import { google } from "googleapis";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const USER_IDS = new Set([
  "akash",
  "ayush",
  "rishabh",
  "sarvesh",
  "hari",
  "kedar",
  "rohit",
  "aleem",
]);

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function undoTarget(id) {
  if (!id.startsWith("undo:")) return null;
  const parts = id.split(":");
  return parts.length >= 3 ? parts.slice(1, -1).join(":") : null;
}

const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: required("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    private_key: required("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
  },
  scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
});
const sheets = google.sheets({ version: "v4", auth });
const sheetName = process.env.GOOGLE_SHEET_NAME || "Strikes";
const response = await sheets.spreadsheets.values.get({
  spreadsheetId: required("GOOGLE_SHEET_ID"),
  range: `'${sheetName.replaceAll("'", "''")}'!A2:E`,
  majorDimension: "ROWS",
});

const rows = (response.data.values ?? []).flatMap((row) => {
  const [id, userId, date, reportedBy, createdAt] = row.map((cell) => String(cell ?? "").trim());
  if (!id || !USER_IDS.has(userId) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !createdAt) {
    return [];
  }
  return [{ id, userId, date, reportedBy, createdAt, reversalOf: undoTarget(id) }];
});

const events = rows.map(row => ({
  id: row.id,
  user_id: row.userId,
  event_date: row.date,
  reported_by: row.reportedBy || "legacy",
  reported_by_email: null,
  created_at: new Date(row.createdAt).toISOString(),
  reversal_of: row.reversalOf,
}));
const sql = postgres(required("DATABASE_URL"), { max: 1, prepare: false });
try {
  const added = await sql.begin(async (transaction) => {
    await transaction`lock table public.strike_events, public.recovered_counts in share row exclusive mode`;
    const recovered = await transaction`select 1 from public.recovered_counts limit 1`;
    if (recovered.length) {
      throw new Error("Use a separate database for a full Sheet import to avoid double-counting recovered balances.");
    }
    if (!events.length) return 0;
    const inserted = await transaction`
      insert into public.strike_events ${transaction(events)} on conflict (id) do nothing returning id
    `;
    return inserted.length;
  });
  console.log(`Added ${added} of ${rows.length} Sheet events.`);
} finally {
  await sql.end();
}
