import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { apiError } from "@/lib/api";
import { getReporterAccess } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { saveChallengeWeekday } from "@/lib/settings";

export const dynamic = "force-dynamic";

const schema = z.object({ challengeWeekday: z.number().int().min(0).max(6) });

export async function PUT(request: NextRequest) {
  const limited = rateLimit(request, { scope: "admin", limit: 10 });
  if (limited) return limited;
  if (request.headers.get("origin") !== (process.env.APP_ORIGIN || request.nextUrl.origin)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  try {
    const access = await getReporterAccess();
    if (!access.admin || !access.email) {
      return NextResponse.json({ error: "Administrator access required" }, { status: access.authenticated ? 403 : 401 });
    }
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Choose a weekday from Sunday to Saturday" }, { status: 400 });
    }
    await saveChallengeWeekday(parsed.data.challengeWeekday, access.email);
    return NextResponse.json(parsed.data);
  } catch (error) {
    return apiError(error);
  }
}
