/**
 * Server-side error tracking, Vercel-native (ADR-14): Next.js calls
 * `onRequestError` for every unhandled server error — renders, route
 * handlers, server actions, the proxy — and this hook turns each into one
 * structured, PII-scrubbed `request_error` log line. Vercel Observability
 * collects, groups, and alerts on those; a log drain can forward them
 * anywhere else. No error ever leaves with its raw payload: the logger's
 * scrubber sweeps messages and stacks, and request headers (cookies, auth)
 * are never included at all.
 */

import type { Instrumentation } from "next";
import { logEvent } from "@/lib/observability";

export function register(): void {
  logEvent("info", "server_started", {
    runtime: process.env.NEXT_RUNTIME ?? "unknown",
  });
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : undefined;
  logEvent("error", "request_error", {
    error,
    digest,
    // The path may carry user input in its query string; log the pathname
    // only — the route template in `context` is what groups errors anyway.
    path: request.path.split("?")[0],
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
    routerKind: context.routerKind,
  });
};
