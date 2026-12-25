CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"hand_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"mode" text NOT NULL,
	"chart_set" text NOT NULL,
	"chart_id" text NOT NULL,
	"hand_class" text NOT NULL,
	"hero_position" text NOT NULL,
	"villain_position" text,
	"villain_profile" text,
	"chosen_action" text NOT NULL,
	"correct_action" text NOT NULL,
	"credit" double precision NOT NULL,
	"distance" integer,
	"difficulty" integer NOT NULL,
	"elo_before" double precision NOT NULL,
	"elo_after" double precision NOT NULL,
	"response_ms" integer NOT NULL,
	"is_replay" boolean NOT NULL
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"mode" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decisions_mode_created_at" ON "decisions" USING btree ("mode","created_at","id");--> statement-breakpoint
CREATE INDEX "login_attempts_created_at" ON "login_attempts" USING btree ("created_at");