# Zip It! Challenge

A public, mobile-first scoreboard for eight friends trying to keep their language clean. Anyone can view the board. Adding or undoing a strike requires Google sign-in with one of the eight server-side allowlisted email addresses.

## Stack

Next.js App Router, React, TypeScript, Zustand, Neon Postgres, Drizzle ORM, and Neon Auth. All database and auth secrets stay server-side. The browser keeps a persisted optimistic daily cache so strike buttons react immediately while Neon confirms the write.

## Run locally

Requirements: Node.js 20.9 or newer and a Neon project with Neon Auth enabled.

```bash
npm install
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The fixed names, IDs, and colours live in `lib/users.ts`.

## Neon database setup

1. Create a project at [console.neon.tech](https://console.neon.tech/).
2. Copy the pooled Postgres connection string from **Connect** into `DATABASE_URL`.
3. Run `npm run db:migrate`. Drizzle creates the append-only `strike_events` table and indexes.
4. Use `npm run db:generate` after future schema changes, then run `npm run db:migrate`.

Every strike is inserted as a new event. Undo inserts a separate reversal event linked by `reversal_of`; it never deletes or rewrites the original. A partial unique index ensures one original strike cannot be reversed twice.

## Neon Auth and Google OAuth

1. In the Neon project, open **Auth** and enable it for the production branch.
2. Under **Auth → Configuration → Domains**, enable **Allow Localhost** for local development. Add the deployed HTTPS origin before production.
3. Under **OAuth providers**, add **Google**. Neon shared keys are convenient for local development; configure your own Google OAuth credentials before production.
4. Copy the displayed Auth URL into `NEON_AUTH_BASE_URL`.
5. Generate `NEON_AUTH_COOKIE_SECRET` with `openssl rand -hex 32`.
6. Set `REPORTER_EMAIL_MAP` to a JSON object mapping each approved lowercase Google email to one of the eight fixed user IDs.

Neon Auth currently allows public signup, so authentication alone does not grant write access. Every mutation re-checks the signed-in email against `REPORTER_EMAIL_MAP` on the server. Authenticated accounts outside that list can only view the public scoreboard.

## Import existing Google Sheet history

The one-time importer expects the legacy header row:

| id | user_id | date | reported_by | created_at |
| --- | --- | --- | --- | --- |

For the import only:

1. Enable Google Sheets API in Google Cloud.
2. Create a service account and JSON key.
3. Share the Sheet with the service account email as **Viewer** or **Editor**.
4. Add `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, and optionally `GOOGLE_SHEET_NAME` to `.env.local`.
5. Run `npm run db:import-sheets`.

The importer is idempotent: existing event IDs are skipped, and reversal IDs are converted into `reversal_of` links.

## API

- `GET /api/users`
- `GET /api/session` — current Google reporter and allowlist status
- `GET /api/strikes?date=YYYY-MM-DD`
- `GET /api/strikes/week?start=YYYY-MM-DD`
- `GET /api/strikes/summary`
- `POST /api/strikes` with `{ "user_id", "date" }` — approved Google reporter required
- `DELETE /api/strikes/:id` — approved Google reporter required

Reads are public. Unknown user IDs, malformed dates, and future dates return `400`. Missing authentication returns `401`; a signed-in but unapproved Google account returns `403`. Writes are limited per IP, and undoing a missing or already reversed event returns `409`.

## Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
