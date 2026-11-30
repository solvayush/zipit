# Zip My Mouth Challenge

A public scoreboard for eight friends. Each active strike adds ₹20 to the pot. Approved Google accounts can add or undo a strike on the current challenge day. The owner selects the recurring weekday in the dashboard’s admin panel. Friday is the initial setting. Changes apply immediately and preserve historical scores.

## Run locally

Use Node 22.13+, Docker and the Supabase CLI. Run `npm ci`, copy `.env.example` to `.env.local`, and start the local services with `npx supabase start`. For an existing local instance, apply pending migrations with `npx supabase migration up --local`. Use `npx supabase status` to obtain the URL, publishable key and Postgres connection string. Set them in `.env.local` as `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `DATABASE_URL`. Start the app with `npm run dev -- --hostname 127.0.0.1 --port 3468`.

## Google sign-in

1. Create a Google OAuth web client. Register the callback shown by Supabase (locally `http://127.0.0.1:54321/auth/v1/callback`, hosted `https://<project-ref>.supabase.co/auth/v1/callback`).
2. For local Supabase, supply `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` to the CLI environment. Enable the Google provider in `supabase/config.jsonc` and restart the local Supabase services. For hosted Supabase, enable Google under Authentication → Sign In / Providers and enter those credentials there.
3. In Supabase URL Configuration, set the Site URL to the app origin and allow its exact `/auth/callback` URL. Production uses `https://zipmymouth.vercel.app/auth/callback`. Supabase handles Google's response and redirects the browser to the app to establish the session.
4. Set `ADMIN_EMAIL` to the owner's verified Google email. After first sign-in, set `ADMIN_SUPABASE_USER_ID` to their user UUID from Supabase Authentication → Users to pin admin access to that account. Keep `REPORTER_EMAIL_MAP` for approved reporters. The server enforces both permissions.

For production, apply the migration in `supabase/migrations` to your chosen Supabase project and restore the snapshot before switching the Vercel environment. Set APP_ORIGIN to the exact production app origin. Set the hosted URL, publishable key, server-only Postgres connection string (transaction pooler), owner and reporter settings in Vercel and redeploy. Keep Google client secrets in the provider configuration.

## Restore the November 30 public snapshot

Before accepting new strikes, point the environment at a fresh database and run:

```sh
npm run db:import-recovery -- /path/to/zipit-recovery
```

The importer stores the original public audit events in `strike_events` and the remaining active counts by date and participant in `recovered_counts`. These balances contribute to the scoreboard, fine totals and streaks. The audit shows only documented events. The snapshot includes the roster, summary, all challenge weeks and daily details for dates with active strikes. Private emails, sessions and push subscriptions require separate access or fresh registration.

If you have the original Google Sheet, import it into a separate empty database using `npm run db:import-sheets`. Configure the Sheet variables in `.env.example` and give the service account read access. The import uses the legacy columns id, user_id, date, reported_by and created_at. Compare totals and date coverage before choosing the dataset for production.

## Push notifications

Keep the existing VAPID public key, private key and subject in Vercel. Approved reporters can register their devices with **Notify Me** after signing in. Each strike and undo sends a notification to the target’s registered devices.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
```
