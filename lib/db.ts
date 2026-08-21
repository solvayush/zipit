import "server-only";

import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";

import * as schema from "@/db/schema";

let sqlClient: NeonQueryFunction<false, false> | null = null;
let database: NeonHttpDatabase<typeof schema> | null = null;

function databaseUrl(): string {
  const value = process.env.DATABASE_URL?.trim();
  if (!value) throw new Error("Missing required environment variable: DATABASE_URL");
  return value;
}

export function getSqlClient(): NeonQueryFunction<false, false> {
  if (!sqlClient) sqlClient = neon(databaseUrl());
  return sqlClient;
}

export function getDatabase(): NeonHttpDatabase<typeof schema> {
  if (!database) database = drizzle(getSqlClient(), { schema });
  return database;
}
