CREATE TABLE "strike_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"event_date" date NOT NULL,
	"reported_by" text NOT NULL,
	"reported_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reversal_of" text
);
--> statement-breakpoint
CREATE INDEX "strike_events_date_user_idx" ON "strike_events" USING btree ("event_date","user_id");--> statement-breakpoint
CREATE INDEX "strike_events_created_at_idx" ON "strike_events" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "strike_events_reversal_of_uidx" ON "strike_events" USING btree ("reversal_of") WHERE "strike_events"."reversal_of" is not null;