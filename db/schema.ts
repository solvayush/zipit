import { sql } from "drizzle-orm";
import { date, index, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const strikeEvents = pgTable(
  "strike_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    eventDate: date("event_date", { mode: "string" }).notNull(),
    reportedBy: text("reported_by").notNull(),
    reportedByEmail: text("reported_by_email"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    reversalOf: text("reversal_of"),
  },
  (table) => [
    index("strike_events_date_user_idx").on(table.eventDate, table.userId),
    index("strike_events_created_at_idx").on(table.createdAt),
    uniqueIndex("strike_events_reversal_of_uidx")
      .on(table.reversalOf)
      .where(sql`${table.reversalOf} is not null`),
  ],
);

export type StrikeEventRow = typeof strikeEvents.$inferSelect;
export type NewStrikeEventRow = typeof strikeEvents.$inferInsert;

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_uidx").on(table.endpoint),
    index("push_subscriptions_user_id_idx").on(table.userId),
  ],
);

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
