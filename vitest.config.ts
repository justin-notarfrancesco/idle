import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    include: [
      "lib/**/*.test.{ts,tsx}",
      "app/**/*.test.{ts,tsx}",
      "components/**/*.test.{ts,tsx}",
    ],
    coverage: {
      provider: "v8",
      // lib/money is the credibility core: it must stay at 100%. Other
      // directories opt in as they grow their own suites.
      include: [
        "lib/money/**/*.ts",
        "lib/rates/**/*.ts",
        "lib/ledger/**/*.ts",
        "lib/analysis/**/*.ts",
        "lib/orgs/**/*.ts",
        "lib/billing/**/*.ts",
        "lib/bank/**/*.ts",
        "lib/observability/**/*.ts",
      ],
      // lib/rates/index.ts is the "use cache" wrapper — it only runs inside
      // the Next.js runtime, so it is exercised by e2e, not unit tests.
      // lib/ledger/postgres.ts and lib/orgs/service.ts need a real database:
      // they are covered by the integration suite (`pnpm test:db`) that CI
      // runs against a Neon branch per PR, not by the unit-coverage run.
      // The server-only wrappers (lib/ledger/server.ts, lib/orgs/server.ts,
      // lib/orgs/actions.ts, lib/orgs/index.ts, and their lib/billing
      // equivalents incl. stripe.ts) only run inside Next.js;
      // lib/billing/service.ts needs a real database like the others.
      exclude: [
        "lib/**/*.test.ts",
        "lib/rates/index.ts",
        "lib/ledger/postgres.ts",
        "lib/ledger/server.ts",
        "lib/orgs/service.ts",
        "lib/orgs/server.ts",
        "lib/orgs/actions.ts",
        "lib/orgs/index.ts",
        "lib/billing/service.ts",
        "lib/billing/stripe.ts",
        "lib/billing/server.ts",
        "lib/billing/actions.ts",
        "lib/billing/index.ts",
        // Same split for the bank layer: the Plaid client, orchestration,
        // and actions only run inside Next.js; the database service needs
        // a real Postgres (integration suite).
        "lib/bank/plaid.ts",
        "lib/bank/server.ts",
        "lib/bank/actions.ts",
        "lib/bank/service.ts",
        "lib/bank/index.ts",
        // The Upstash limiter factory talks to a real Redis — deployment
        // exercises it; the decision logic it feeds is fully covered.
        "lib/observability/redis.ts",
        "lib/observability/index.ts",
      ],
      thresholds: {
        "lib/money/**/*.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        // functions < 100 because v8 counts uncalled default-parameter
        // arrows (`fetchImpl = fetch`, `now = () => new Date()`) as functions.
        "lib/rates/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // functions < 100 for the same default-parameter-arrow reason.
        "lib/ledger/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // Roles, request-source parsing, and the viewer guard are small and
        // pure — the authorization layer holds the ledger's bar.
        "lib/orgs/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // The plan catalog and webhook translation are what entitlements
        // hang off — same bar as the org authorization layer.
        "lib/billing/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // Token crypto, the balance reconstruction, and the revocation
        // rules are the load-bearing parts of the bank layer.
        "lib/bank/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // The scrubber is the PII promise and the limiter verdict is the
        // abuse brake — both are pure and hold the ledger's bar.
        "lib/observability/**/*.ts": {
          statements: 95,
          branches: 90,
          functions: 85,
          lines: 95,
        },
        // The opportunity-cost math is the product's headline claim — it
        // holds the same bar as lib/money.
        "lib/analysis/**/*.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": new URL(".", import.meta.url).pathname,
    },
  },
});
