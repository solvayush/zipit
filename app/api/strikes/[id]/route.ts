import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireReporter } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createUndoEvent } from "@/lib/events";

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
  try {
    const event = await createUndoEvent({
      targetId: id,
      reportedBy: reporter.userId,
      reportedByEmail: reporter.email,
    });
    if (!event) {
      return NextResponse.json({ error: "Strike not found or already undone" }, { status: 409 });
    }
    return NextResponse.json({ event });
  } catch (error) {
    return apiError(error);
  }
}
