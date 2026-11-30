import { NextRequest, NextResponse } from "next/server";

import { getAuth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const origin = process.env.APP_ORIGIN || request.nextUrl.origin;
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    try {
      const auth = await getAuth();
      const { error } = await auth.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL("/", origin));
    } catch (error) {
      console.error("Google sign-in callback failed", error);
    }
  }
  return NextResponse.redirect(new URL("/?auth_error=google", origin));
}
