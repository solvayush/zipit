import "server-only";

import { NextRequest, NextResponse } from "next/server";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

function clientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

export function rateLimit(
  request: NextRequest,
  options: { scope: string; limit: number; windowMs?: number },
): NextResponse | null {
  const windowMs = options.windowMs ?? 60_000;
  const key = `${options.scope}:${clientIp(request)}`;
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }

  current.count += 1;
  if (current.count <= options.limit) return null;

  const retryAfter = Math.max(1, Math.ceil((current.resetAt - now) / 1_000));
  return NextResponse.json(
    { error: "Too many requests. Give the scoreboard a breather." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

export function clearRateLimitBucketsForTests(): void {
  buckets.clear();
}
