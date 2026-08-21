import { NextRequest, NextResponse } from "next/server";

import { apiError } from "@/lib/api";
import { readAuditEvents } from "@/lib/events";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, { scope: "read", limit: 120 });
  if (limited) return limited;

  try {
    const events = await readAuditEvents();
    return NextResponse.json({
      events: events.map((event) => ({
        id: event.id,
        user_id: event.user_id,
        date: event.date,
        reported_by: event.reported_by,
        created_at: event.created_at,
        reversal_of: event.reversal_of ?? null,
      })),
    });
  } catch (error) {
    return apiError(error);
  }
}
