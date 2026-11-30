import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: vi.fn() }) }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser } }) }));

import { getReporterAccess, requireReporter } from "@/lib/auth";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-key");
  vi.stubEnv("ADMIN_SUPABASE_USER_ID", "");
  vi.stubEnv("REPORTER_EMAIL_MAP", '{"ayush@example.com":"ayush"}');
  vi.stubEnv("ADMIN_EMAIL", "ayush@example.com");
  getUser.mockReset();
});

describe("Google reporter and admin access", () => {
  it("requires a verified session for both permissions", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ayush@example.com", identities: [{ provider: "google", identity_data: { email: "ayush@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ authenticated: true, allowed: false, admin: false, user: null });
    expect(await requireReporter()).toEqual({ ok: false, authenticated: true });
  });

  it("grants the configured owner admin access and maps their reporter identity", async () => {
    getUser.mockResolvedValue({ data: { user: { email: " AYUSH@EXAMPLE.COM ", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "ayush@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: true, admin: true, user: { id: "ayush" } });
    expect(await requireReporter()).toEqual({ ok: true, userId: "ayush", email: "ayush@example.com" });
  });

  it("keeps admin permission limited to the configured owner", async () => {
    vi.stubEnv("ADMIN_EMAIL", "owner@example.com");
    getUser.mockResolvedValue({ data: { user: { email: "ayush@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "ayush@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: true, admin: false });
  });

  it("denies reporter access to an unmapped Google account", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "someone@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "someone@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ authenticated: true, allowed: false, admin: false, user: null });
  });

  it("denies both permissions without a session", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthSessionMissingError" } });
    expect(await getReporterAccess()).toEqual({ authenticated: false, allowed: false, admin: false, email: null, user: null });
  });

  it("uses the pinned owner ID once configured", async () => {
    vi.stubEnv("ADMIN_SUPABASE_USER_ID", "owner-id");
    getUser.mockResolvedValue({ data: { user: { id: "different-id", email: "ayush@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "ayush@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: true, admin: false });
    getUser.mockResolvedValue({ data: { user: { id: "owner-id", email: "owner@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "owner@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: false, admin: true });
  });

  it("requires a Google identity even for a confirmed allowlisted email", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ayush@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "email" }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: false, admin: false });
  });

  it("propagates verification service failures", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("Auth unavailable") });
    await expect(getReporterAccess()).rejects.toThrow("Auth unavailable");
  });


  it("denies a linked Google identity with a different email", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ayush@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "someone@example.com", email_verified: true } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: false, admin: false });
  });

  it("denies Google identity data without a verified email", async () => {
    getUser.mockResolvedValue({ data: { user: { email: "ayush@example.com", email_confirmed_at: "2026-11-30", identities: [{ provider: "google", identity_data: { email: "ayush@example.com", email_verified: false } }] } }, error: null });
    expect(await getReporterAccess()).toMatchObject({ allowed: false, admin: false });
  });

});
