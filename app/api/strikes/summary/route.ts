import { NextRequest, NextResponse } from "next/server";

import { readSummary } from "@/lib/scoreboard-reads";
import { apiError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, { scope: "read", limit: 120 });
  if (limited) return limited;

  try {
    return NextResponse.json(await readSummary());
  } catch (error) {
    return apiError(error);
  }
}
