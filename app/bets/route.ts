import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { getReporterAccess } from "@/lib/auth";
import { USERS } from "@/lib/users";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return new Response(null, { status: 404 });
  }

  const [template, access] = await Promise.all([
    readFile(join(process.cwd(), "app/bets/bets-prototype.html"), "utf8"),
    getReporterAccess().catch(() => null),
  ]);
  const user = access?.user ?? null;
  const roster = user ? USERS.filter((member) => member.id !== user.id).map(({ id, name }) => ({ id, name })) : [];
  const config = JSON.stringify({ user, roster }).replaceAll("<", "\\u003c");
  const html = template.replace("/* BETS_CONFIG */ null", () => config);

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}
