import { auth } from "@clerk/nextjs/server";
import { auditLogCsv } from "@/lib/analysis";
import { entitlementsFor, retentionCutoff } from "@/lib/billing/plans";
import { getOrgPlan } from "@/lib/billing/service";
import { getDb } from "@/lib/db";
import { getLedgerForOrg } from "@/lib/ledger/server";
import { checkRateLimit, rateLimitMessage } from "@/lib/observability";
import { can } from "@/lib/orgs/roles";
import { getMembership } from "@/lib/orgs/service";

/**
 * Audit log export — CSV over HTTP, and the enforcement point for the
 * export entitlement. The in-app "Export CSV" button downloads from here,
 * and the same URL works from scripts holding a session (API keys are on
 * the roadmap). Optional `kind` and `actor` query params mirror the
 * activity view's filters.
 *
 * Gate order: authentication, then membership (a non-member sees 404, not
 * 403 — org ids shouldn't confirm their own existence), then the plan.
 * The plan's retention window applies to the export exactly as it does to
 * the view.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgId: string }> },
): Promise<Response> {
  const { orgId } = await params;
  const { userId } = await auth();
  if (userId === null) {
    return Response.json({ error: "Sign in to export." }, { status: 401 });
  }
  const membership = await getMembership(getDb(), orgId, userId);
  if (membership === null || !can(membership.role, "view")) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  // Read-only but unbounded-cost (walks the whole audit log) — per-user
  // budget, like the mutating routes (ADR-14).
  const limit = await checkRateLimit("audit_export", userId);
  if (!limit.ok) {
    return Response.json(
      { error: rateLimitMessage(limit.retryAfterSeconds) },
      {
        status: 429,
        headers: { "retry-after": String(limit.retryAfterSeconds) },
      },
    );
  }
  const entitlements = entitlementsFor(await getOrgPlan(getDb(), orgId));
  if (!entitlements.auditExport) {
    return Response.json(
      {
        error:
          "Audit log export is part of the Growth plan. See /pricing, or upgrade from the organization page.",
      },
      { status: 403 },
    );
  }

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const actor = url.searchParams.get("actor");
  const cutoff = retentionCutoff(entitlements.auditRetentionDays);

  const { auditLog } = await getLedgerForOrg(orgId, userId).getSnapshot();
  const events = auditLog.filter(
    (event) =>
      (cutoff === null || new Date(event.timestamp) >= cutoff) &&
      (kind === null || event.kind === kind) &&
      (actor === null || event.actor === actor),
  );

  const today = new Date().toISOString().slice(0, 10);
  return new Response(auditLogCsv(events), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="idle-audit-log-${today}.csv"`,
    },
  });
}
