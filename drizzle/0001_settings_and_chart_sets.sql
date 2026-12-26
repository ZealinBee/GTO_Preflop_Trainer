CREATE TABLE "chart_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY NOT NULL,
	"chart_mode" text NOT NULL,
	"active_set_id" uuid,
	"session_length" integer NOT NULL,
	"start_elo" integer NOT NULL,
	"reviewed_charts" text,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_active_set_id_chart_sets_id_fk" FOREIGN KEY ("active_set_id") REFERENCES "public"."chart_sets"("id") ON DELETE set null ON UPDATE no action;