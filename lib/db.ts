import "server-only";

import postgres from "postgres";

let database: ReturnType<typeof postgres> | undefined;

export function getDatabase(): ReturnType<typeof postgres> {
  if (!database) {
    const url = process.env.DATABASE_URL?.trim();
    if (!url) throw new Error("Missing required environment variable: DATABASE_URL");
    database = postgres(url, {
      // Supabase's transaction pooler does not support prepared statements.
      prepare: false,
      max: 5,
      connect_timeout: 10,
      idle_timeout: 20,
    });
  }
  return database;
}
