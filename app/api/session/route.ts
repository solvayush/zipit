import { NextResponse } from "next/server";

import { apiError } from "@/lib/api";
import { getReporterAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getReporterAccess());
  } catch (error) {
    return apiError(error);
  }
}
