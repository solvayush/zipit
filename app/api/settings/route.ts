import { NextResponse } from "next/server";

import { apiError } from "@/lib/api";
import { getChallengeWeekday } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ challengeWeekday: await getChallengeWeekday() });
  } catch (error) {
    return apiError(error);
  }
}
