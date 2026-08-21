import nextEnv from "@next/env";
import { neon } from "@neondatabase/serverless";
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

const sql = neon(required("DATABASE_URL"));
let imported = 0;
for (const row of rows) {
  const result = await sql`
    insert into strike_events (
      id, user_id, event_date, reported_by, reported_by_email, created_at, reversal_of
    ) values (
      ${row.id}, ${row.userId}, ${row.date}, ${row.reportedBy || "legacy"},
      null, ${row.createdAt}, ${row.reversalOf}
    )
    on conflict do nothing
    returning id
  `;
  imported += result.length;
}

console.log(`Sheet rows read: ${rows.length}`);
console.log(`New rows imported: ${imported}`);
console.log(`Already present or conflicting: ${rows.length - imported}`);
