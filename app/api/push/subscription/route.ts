import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { apiError } from "@/lib/api";
import { requireReporter } from "@/lib/auth";
import { removeUserPushSubscription, savePushSubscription } from "@/lib/push";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const subscriptionSchema = z.object({
  endpoint: z.url().max(4096),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(16).max(1024),
    auth: z.string().min(8).max(1024),
  }),
});

const unsubscribeSchema = z.object({ endpoint: z.url().max(4096) });

async function authorizedReporter() {
  const reporter = await requireReporter();
  if (reporter.ok) return reporter;
  return NextResponse.json(
    { error: reporter.authenticated ? "This Google account is not approved for notifications." : "Sign in with Google to manage notifications." },
    { status: reporter.authenticated ? 403 : 401 },
  );
}

export async function POST(request: NextRequest) {
  const limited = rateLimit(request, { scope: "push", limit: 20 });
  if (limited) return limited;

  try {
    const reporter = await authorizedReporter();
    if (reporter instanceof NextResponse) return reporter;
    const parsed = subscriptionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
    }
    await savePushSubscription(reporter.userId, parsed.data);
    return NextResponse.json({ subscribed: true });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  const limited = rateLimit(request, { scope: "push", limit: 20 });
  if (limited) return limited;

  try {
    const reporter = await authorizedReporter();
    if (reporter instanceof NextResponse) return reporter;
    const parsed = unsubscribeSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid push subscription." }, { status: 400 });
    }
    await removeUserPushSubscription(reporter.userId, parsed.data.endpoint);
    return NextResponse.json({ subscribed: false });
  } catch (error) {
    return apiError(error);
  }
}
