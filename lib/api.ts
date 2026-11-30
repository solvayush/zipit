import { NextResponse } from "next/server";

export function apiError(error: unknown): NextResponse {
  console.error(error);
  const missingEnvironment = error instanceof Error && error.message.startsWith("Missing required environment");
  const message = missingEnvironment && /SUPABASE|REPORTER_EMAIL_MAP/.test(error.message)
    ? "Google reporter access is not configured yet."
    : missingEnvironment
      ? "The scoreboard is not connected to Postgres yet."
      : "The scoreboard is temporarily unavailable.";
  return NextResponse.json({ error: message }, { status: 503 });
}
