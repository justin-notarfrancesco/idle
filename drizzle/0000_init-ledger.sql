CREATE TABLE "accounts" (
	"org_id" uuid NOT NULL,
	"id" text NOT NULL,
	"kind" text NOT NULL,
	"display_name" text NOT NULL,
	"internal" boolean NOT NULL,
	"normal_balance" text NOT NULL,
	CONSTRAINT "accounts_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "accounts_kind_check" CHECK ("accounts"."kind" in ('checking', 'treasury', 'money_market', 'external')),
	CONSTRAINT "accounts_normal_balance_check" CHECK ("accounts"."normal_balance" in ('debit', 'credit'))
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"org_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"timestamp" timestamp with time zone NOT NULL,
	"actor" text NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"ref_id" text,
	CONSTRAINT "audit_events_org_id_seq_pk" PRIMARY KEY("org_id","seq"),
	CONSTRAINT "audit_events_kind_check" CHECK ("audit_events"."kind" in ('journal_entry', 'transfer_transition', 'demo')),
	CONSTRAINT "audit_events_seq_nonnegative_check" CHECK ("audit_events"."seq" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"org_id" uuid NOT NULL,
	"id" text NOT NULL,
	"seq" bigserial NOT NULL,
	"date" date NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "ledger_entries_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "ledger_entries_seq_unique" UNIQUE("seq")
);
--> statement-breakpoint
CREATE TABLE "ledger_lines" (
	"org_id" uuid NOT NULL,
	"entry_id" text NOT NULL,
	"idx" smallint NOT NULL,
	"account_id" text NOT NULL,
	"direction" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	CONSTRAINT "ledger_lines_org_id_entry_id_idx_pk" PRIMARY KEY("org_id","entry_id","idx"),
	CONSTRAINT "ledger_lines_direction_check" CHECK ("ledger_lines"."direction" in ('debit', 'credit')),
	CONSTRAINT "ledger_lines_amount_positive_check" CHECK ("ledger_lines"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'owner' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_members_org_id_user_id_pk" PRIMARY KEY("org_id","user_id"),
	CONSTRAINT "organization_members_role_check" CHECK ("organization_members"."role" in ('owner', 'admin', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"next_transfer_seq" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tbill_positions" (
	"org_id" uuid NOT NULL,
	"id" text NOT NULL,
	"cusip" text NOT NULL,
	"term" text NOT NULL,
	"face_value_cents" bigint NOT NULL,
	"purchase_price_cents" bigint NOT NULL,
	"purchase_date" date NOT NULL,
	"maturity_date" date NOT NULL,
	"discount_rate" text NOT NULL,
	"investment_rate" text NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "tbill_positions_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "tbill_positions_status_check" CHECK ("tbill_positions"."status" in ('open', 'matured')),
	CONSTRAINT "tbill_positions_amounts_check" CHECK ("tbill_positions"."face_value_cents" > 0 and "tbill_positions"."purchase_price_cents" > 0 and "tbill_positions"."face_value_cents" > "tbill_positions"."purchase_price_cents")
);
--> statement-breakpoint
CREATE TABLE "transfer_events" (
	"org_id" uuid NOT NULL,
	"transfer_id" text NOT NULL,
	"seq" smallint NOT NULL,
	"action" text NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "transfer_events_org_id_transfer_id_seq_pk" PRIMARY KEY("org_id","transfer_id","seq"),
	CONSTRAINT "transfer_events_action_check" CHECK ("transfer_events"."action" in ('draft', 'submit', 'approve', 'reject', 'initiate', 'settle', 'fail'))
);
--> statement-breakpoint
CREATE TABLE "transfers" (
	"org_id" uuid NOT NULL,
	"id" text NOT NULL,
	"from_account_id" text NOT NULL,
	"to_account_id" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"memo" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"submitted_by" text,
	"approved_by" text,
	"initiated_at" timestamp with time zone,
	"expected_settlement_date" date,
	"settled_at" timestamp with time zone,
	"rejection_reason" text,
	"failure_reason" text,
	"bill_term" text,
	"bill_cusip" text,
	"bill_face_value_cents" bigint,
	"bill_discount_rate" text,
	"bill_investment_rate" text,
	CONSTRAINT "transfers_org_id_id_pk" PRIMARY KEY("org_id","id"),
	CONSTRAINT "transfers_status_check" CHECK ("transfers"."status" in ('draft', 'pending_approval', 'approved', 'processing', 'settled', 'rejected', 'failed')),
	CONSTRAINT "transfers_amount_positive_check" CHECK ("transfers"."amount_cents" > 0),
	CONSTRAINT "transfers_accounts_differ_check" CHECK ("transfers"."from_account_id" <> "transfers"."to_account_id"),
	CONSTRAINT "transfers_bill_all_or_none_check" CHECK (("transfers"."bill_term" is null) = ("transfers"."bill_cusip" is null) and ("transfers"."bill_term" is null) = ("transfers"."bill_face_value_cents" is null) and ("transfers"."bill_term" is null) = ("transfers"."bill_discount_rate" is null) and ("transfers"."bill_term" is null) = ("transfers"."bill_investment_rate" is null))
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_lines" ADD CONSTRAINT "ledger_lines_entry_fk" FOREIGN KEY ("org_id","entry_id") REFERENCES "public"."ledger_entries"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_lines" ADD CONSTRAINT "ledger_lines_account_fk" FOREIGN KEY ("org_id","account_id") REFERENCES "public"."accounts"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tbill_positions" ADD CONSTRAINT "tbill_positions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfer_events" ADD CONSTRAINT "transfer_events_transfer_fk" FOREIGN KEY ("org_id","transfer_id") REFERENCES "public"."transfers"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_from_account_fk" FOREIGN KEY ("org_id","from_account_id") REFERENCES "public"."accounts"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_to_account_fk" FOREIGN KEY ("org_id","to_account_id") REFERENCES "public"."accounts"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_lines_account_idx" ON "ledger_lines" USING btree ("org_id","account_id");--> statement-breakpoint
CREATE INDEX "organization_members_user_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transfers_status_idx" ON "transfers" USING btree ("org_id","status");