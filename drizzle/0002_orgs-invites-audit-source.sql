CREATE TABLE "organization_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"invited_by" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	"accepted_by" text,
	CONSTRAINT "organization_invites_role_check" CHECK ("organization_invites"."role" in ('admin', 'viewer')),
	CONSTRAINT "organization_invites_status_check" CHECK ("organization_invites"."status" in ('pending', 'accepted', 'declined', 'revoked')),
	CONSTRAINT "organization_invites_email_lowercase_check" CHECK ("organization_invites"."email" = lower("organization_invites"."email"))
);
--> statement-breakpoint
ALTER TABLE "audit_events" DROP CONSTRAINT "audit_events_kind_check";--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "organization_members" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "organization_members" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "organization_invites" ADD CONSTRAINT "organization_invites_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organization_invites_org_idx" ON "organization_invites" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "organization_invites_email_idx" ON "organization_invites" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_invites_pending_unique" ON "organization_invites" USING btree ("org_id","email") WHERE "organization_invites"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_kind_check" CHECK ("audit_events"."kind" in ('journal_entry', 'transfer_transition', 'demo', 'org'));