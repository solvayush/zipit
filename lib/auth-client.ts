"use client";

import { createBrowserClient } from "@supabase/ssr";

export function getAuthClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Google sign-in is not configured yet.");
  return createBrowserClient(url, key);
}
