import { NextResponse } from "next/server";

export function apiError(error: unknown): NextResponse {
  console.error(error);
  const missingEnvironment = error instanceof Error && error.message.startsWith("Missing required environment");
  const message = missingEnvironment && /NEON_AUTH|REPORTER_EMAIL_MAP/.test(error.message)
    ? "Google reporter access is not configured yet."
    : missingEnvironment
      ? "The scoreboard is not connected to Neon yet."
      : "The scoreboard could not reach Neon.";
  return NextResponse.json({ error: message }, { status: 503 });
}
