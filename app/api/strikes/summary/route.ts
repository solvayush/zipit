import { NextRequest, NextResponse } from "next/server";

import { aggregateSummary } from "@/lib/aggregate";
import { apiError } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";
import { readEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, { scope: "read", limit: 120 });
  if (limited) return limited;

  try {
    return NextResponse.json(aggregateSummary(await readEvents()));
  } catch (error) {
    return apiError(error);
  }
}
