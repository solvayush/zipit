import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { findUser, isUserId, type UserId } from "@/lib/users";

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export async function getAuth() {
  const cookieStore = await cookies();
  return createServerClient(
    requiredEnvironment("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnvironment("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (values) => {
          for (const { name, value, options } of values) cookieStore.set(name, value, options);
        },
      },
    },
  );
}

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
  admin: boolean;
  email: string | null;
  user: { id: UserId; name: string } | null;
};

export async function getReporterAccess(): Promise<ReporterAccess> {
  const auth = await getAuth();
  // getUser validates the cookie's access token with Supabase Auth.
  const { data, error } = await auth.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") throw error;
  const identity = data.user;
  const email = identity?.email?.trim().toLowerCase() ?? null;
  if (!email) return { authenticated: false, allowed: false, admin: false, email: null, user: null };

  const verified = Boolean(identity?.email_confirmed_at)
    && identity?.identities?.some((entry) => entry.provider === "google"
      && entry.identity_data?.email_verified === true
      && typeof entry.identity_data?.email === "string"
      && entry.identity_data.email.trim().toLowerCase() === email) === true;
  const userId = verified ? reporterEmailMap().get(email) : null;
  const user = userId ? findUser(userId) : null;
  const adminId = process.env.ADMIN_SUPABASE_USER_ID?.trim();
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const admin = verified && (adminId ? identity?.id === adminId : Boolean(adminEmail) && email === adminEmail);
  return {
    authenticated: true,
    allowed: Boolean(user),
    admin,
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
