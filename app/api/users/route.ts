import { NextResponse } from "next/server";

import { USERS } from "@/lib/users";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ users: USERS });
}
