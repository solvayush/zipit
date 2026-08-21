import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { aggregateDay } from "@/lib/aggregate";
import { apiError } from "@/lib/api";
import { requireReporter } from "@/lib/auth";
import { isDateString, isFutureDate } from "@/lib/dates";
import { rateLimit } from "@/lib/rate-limit";
import { appendEvent, createStrikeEvent, readEvents } from "@/lib/events";
import { canLogStrikeOnDate } from "@/lib/game";
import { sendTargetPush } from "@/lib/push";
import { findUser, isUserId } from "@/lib/users";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  user_id: z.string().min(1),
  date: z.string().min(1),
});

export async function GET(request: NextRequest) {
  const limited = rateLimit(request, { scope: "read", limit: 120 });
  if (limited) return limited;

  const date = request.nextUrl.searchParams.get("date") ?? "";
  if (!isDateString(date)) {
    return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  }

  try {
    return NextResponse.json(aggregateDay(await readEvents(), date));
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  const limited = rateLimit(request, { scope: "write", limit: 30 });
  if (limited) return limited;

  let reporter: Awaited<ReturnType<typeof requireReporter>>;
  try {
    reporter = await requireReporter();
  } catch (error) {
    return apiError(error);
  }
  if (!reporter.ok) {
    return NextResponse.json(
      { error: reporter.authenticated ? "This Google account is not approved to report strikes." : "Sign in with Google to log a strike." },
      { status: reporter.authenticated ? 403 : 401 },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid strike payload" }, { status: 400 });
  }
  if (!isUserId(parsed.data.user_id)) {
    return NextResponse.json({ error: "Unknown user_id" }, { status: 400 });
  }
  if (!isDateString(parsed.data.date)) {
    return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  }
  if (isFutureDate(parsed.data.date)) {
    return NextResponse.json({ error: "Future dates are not allowed" }, { status: 400 });
  }
  if (!canLogStrikeOnDate(parsed.data.date)) {
    return NextResponse.json(
      { error: "The Friday Fine jar only accepts strikes on the current Friday." },
      { status: 400 },
    );
  }

  const event = createStrikeEvent({
    userId: parsed.data.user_id,
    date: parsed.data.date,
    reportedBy: reporter.userId,
    reportedByEmail: reporter.email,
  });
  try {
    await appendEvent(event);
    const target = findUser(event.user_id)!;
    const reporterUser = findUser(reporter.userId)!;
    after(() => sendTargetPush({
      targetUserId: target.id,
      targetName: target.name,
      reporterName: reporterUser.name,
      action: "strike",
      eventId: event.id,
    }).catch((error) => console.error("Strike saved, but push delivery failed", error)));
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
