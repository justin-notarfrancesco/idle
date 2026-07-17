CREATE TABLE "plaid_accounts" (
	"org_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"mask" text,
	"type" text NOT NULL,
	"subtype" text,
	"available_cents" bigint,
	"current_cents" bigint,
	"balance_as_of" timestamp with time zone,
	CONSTRAINT "plaid_accounts_org_id_id_pk" PRIMARY KEY("org_id","id")
);
--> statement-breakpoint
CREATE TABLE "plaid_items" (
	"org_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"plaid_item_id" text NOT NULL,
	"institution_id" text,
	"institution_name" text NOT NULL,
	"access_token_ciphertext" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"transactions_cursor" text,
	"connected_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "plaid_items_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "plaid_items_status_check" CHECK ("plaid_items"."status" in ('active', 'login_required', 'revoked')),
	CONSTRAINT "plaid_items_revoked_token_check" CHECK (("plaid_items"."status" = 'revoked') = ("plaid_items"."access_token_ciphertext" = ''))
);
--> statement-breakpoint
CREATE TABLE "plaid_transactions" (
	"org_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"id" text NOT NULL,
	"date" date NOT NULL,
	"name" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"pending" boolean DEFAULT false NOT NULL,
	CONSTRAINT "plaid_transactions_org_id_id_pk" PRIMARY KEY("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "audit_events" DROP CONSTRAINT "audit_events_kind_check";--> statement-breakpoint
ALTER TABLE "plaid_accounts" ADD CONSTRAINT "plaid_accounts_item_fk" FOREIGN KEY ("org_id","item_id") REFERENCES "public"."plaid_items"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaid_items" ADD CONSTRAINT "plaid_items_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plaid_transactions" ADD CONSTRAINT "plaid_transactions_account_fk" FOREIGN KEY ("org_id","account_id") REFERENCES "public"."plaid_accounts"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plaid_accounts_item_idx" ON "plaid_accounts" USING btree ("org_id","item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plaid_items_plaid_item_id_unique" ON "plaid_items" USING btree ("plaid_item_id");--> statement-breakpoint
CREATE INDEX "plaid_transactions_account_date_idx" ON "plaid_transactions" USING btree ("org_id","account_id","date");--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_kind_check" CHECK ("audit_events"."kind" in ('journal_entry', 'transfer_transition', 'demo', 'org', 'bank'));