-- The books are facts: journal entries, their lines, audit events, and
-- transfer transition events can be written once and never changed or
-- removed. Enforced in the database itself so no application bug — or
-- privileged console session — can quietly rewrite history.
-- (`transfers` is a mutable projection of `transfer_events`; `tbill_positions`
-- flips `status` open → matured. Neither is append-only by design.)

CREATE FUNCTION forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint

CREATE TRIGGER ledger_lines_append_only
  BEFORE UPDATE OR DELETE ON "ledger_lines"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint

CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON "audit_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();--> statement-breakpoint

CREATE TRIGGER transfer_events_append_only
  BEFORE UPDATE OR DELETE ON "transfer_events"
  FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
