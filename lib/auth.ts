import "server-only";

import { createNeonAuth } from "@neondatabase/auth/next/server";

import { findUser, isUserId, type UserId } from "@/lib/users";

function requiredEnvironment(name: "NEON_AUTH_BASE_URL" | "NEON_AUTH_COOKIE_SECRET" | "REPORTER_EMAIL_MAP"): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const auth = createNeonAuth({
  baseUrl: requiredEnvironment("NEON_AUTH_BASE_URL"),
  cookies: {
    secret: requiredEnvironment("NEON_AUTH_COOKIE_SECRET"),
    sessionDataTtl: 60,
  },
});

let cachedEmailMap: Map<string, UserId> | null = null;

function reporterEmailMap(): Map<string, UserId> {
  if (cachedEmailMap) return cachedEmailMap;

  let raw: unknown;
  try {
    raw = JSON.parse(requiredEnvironment("REPORTER_EMAIL_MAP"));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Missing required environment variable: REPORTER_EMAIL_MAP must be valid JSON");
    }
    throw error;
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Missing required environment variable: REPORTER_EMAIL_MAP must be an object");
  }

  const entries = Object.entries(raw).map(([email, userId]) => {
    if (typeof userId !== "string" || !isUserId(userId)) {
      throw new Error(`REPORTER_EMAIL_MAP contains an unknown user ID for ${email}`);
    }
    return [email.trim().toLowerCase(), userId] as const;
  });
  cachedEmailMap = new Map(entries);
  return cachedEmailMap;
}

export type ReporterAccess = {
  authenticated: boolean;
  allowed: boolean;
  email: string | null;
  user: { id: UserId; name: string } | null;
};

export async function getReporterAccess(): Promise<ReporterAccess> {
  const { data } = await auth.getSession();
  const email = data?.user?.email?.trim().toLowerCase() ?? null;
  if (!email) return { authenticated: false, allowed: false, email: null, user: null };

  const userId = reporterEmailMap().get(email) ?? null;
  const user = userId ? findUser(userId) : null;
  return {
    authenticated: true,
    allowed: Boolean(user),
    email,
    user: user ? { id: user.id, name: user.name } : null,
  };
}

export async function requireReporter(): Promise<
  | { ok: true; userId: UserId; email: string }
  | { ok: false; authenticated: boolean }
> {
  const access = await getReporterAccess();
  if (!access.user || !access.email) {
    return { ok: false, authenticated: access.authenticated };
  }
  return { ok: true, userId: access.user.id, email: access.email };
}
