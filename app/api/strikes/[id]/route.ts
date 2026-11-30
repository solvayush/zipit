import { after, NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireReporter } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createUndoEvent } from "@/lib/events";
import { todayInTimeZone } from "@/lib/dates";
import { isChallengeDay } from "@/lib/game";
import { getChallengeWeekday } from "@/lib/settings";
import { sendTargetPush } from "@/lib/push";
import { findUser } from "@/lib/users";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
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
      { error: reporter.authenticated ? "This Google account is not approved to undo strikes." : "Sign in with Google to undo a strike." },
      { status: reporter.authenticated ? 403 : 401 },
    );
  }

  const { id } = await context.params;
  if (!id || id.startsWith("undo:")) {
    return NextResponse.json({ error: "Invalid strike id" }, { status: 400 });
  }
  const actionDate = todayInTimeZone();
  let weekday: number;
  try {
    weekday = await getChallengeWeekday();
  } catch (error) {
    return apiError(error);
  }
  if (!isChallengeDay(actionDate, weekday)) {
    return NextResponse.json(
      { error: "The jar allows undo only on the current challenge day." },
      { status: 400 },
    );
  }
  try {
    const event = await createUndoEvent({
      targetId: id,
      actionDate,
      reportedBy: reporter.userId,
      reportedByEmail: reporter.email,
    });
    if (!event) {
      return NextResponse.json({ error: "Strike not found, not from today, or already undone" }, { status: 409 });
    }
    const target = findUser(event.user_id)!;
    const reporterUser = findUser(reporter.userId)!;
    after(() => sendTargetPush({
      targetUserId: target.id,
      targetName: target.name,
      reporterName: reporterUser.name,
      action: "undo",
      eventId: event.id,
    }).catch((error) => console.error("Undo saved, but push delivery failed", error)));
    return NextResponse.json({ event });
  } catch (error) {
    return apiError(error);
  }
}
