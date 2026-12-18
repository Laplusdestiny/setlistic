CREATE TABLE "setlist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"setlist_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"sung" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setlist_items_setlist_song_unique" UNIQUE("setlist_id","song_id")
);
--> statement-breakpoint
ALTER TABLE "setlist_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "setlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"memo" text,
	"planned_date" date,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "setlists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_setlist_id_setlists_id_fk" FOREIGN KEY ("setlist_id") REFERENCES "public"."setlists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_song_id_songs_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."songs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlist_items" ADD CONSTRAINT "setlist_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setlists" ADD CONSTRAINT "setlists_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "setlist_items_setlist_position_idx" ON "setlist_items" USING btree ("setlist_id","position");--> statement-breakpoint
CREATE INDEX "setlist_items_song_idx" ON "setlist_items" USING btree ("song_id");--> statement-breakpoint
CREATE INDEX "setlists_user_updated_idx" ON "setlists" USING btree ("user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "setlist_items_own_rows" ON "setlist_items" AS PERMISSIVE FOR ALL TO "authenticated" USING ((select auth.uid()) = "setlist_items"."user_id") WITH CHECK ((select auth.uid()) = "setlist_items"."user_id"
        and exists (select 1 from setlists r where r.id = "setlist_items"."setlist_id" and r.user_id = (select auth.uid()))
        and exists (select 1 from songs r where r.id = "setlist_items"."song_id" and r.user_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "setlists_own_rows" ON "setlists" AS PERMISSIVE FOR ALL TO "authenticated" USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);