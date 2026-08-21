import { NextRequest, NextResponse } from "next/server";

import { aggregateWeek } from "@/lib/aggregate";
import { apiError } from "@/lib/api";
import { isDateString, mondayOf } from "@/lib/dates";
import { rateLimit } from "@/lib/rate-limit";
import { readEvents } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, { scope: "read", limit: 120 });
  if (limited) return limited;

  const start = request.nextUrl.searchParams.get("start") ?? "";
  if (!isDateString(start)) {
    return NextResponse.json({ error: "start must be YYYY-MM-DD" }, { status: 400 });
  }
  if (mondayOf(start) !== start) {
    return NextResponse.json({ error: "start must be a Monday" }, { status: 400 });
  }

  try {
    return NextResponse.json(aggregateWeek(await readEvents(), start));
  } catch (error) {
    return apiError(error);
  }
}
