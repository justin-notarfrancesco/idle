# Manual QA checklist

Run against the production build (`pnpm build && pnpm start`), Chromium,
2026-07-10. Automated coverage is noted where a Playwright spec asserts the
same behavior (`pnpm test:e2e`, 25 tests).

## Dashboard

- [x] Hero shows masked money (`$•,•••,•••.••`) before hydration, the real
      total after — no layout shift, no gray-bar flash (Lighthouse CLS ≈ 0)
- [x] Total cash equals the last point of the cash-over-time series
      (`smoke.spec` asserts formatted balances)
- [x] All four account cards show journal-derived balances; treasury card
      shows open positions and accrued-at-market delta
- [x] Hero and every account card click through to the Activity view
      filtered to that account (`activity.spec`)
- [x] Cash-over-time chart: hover crosshair snaps to days, arrow keys walk
      the series when focused, sr-only month-end table present
- [x] Yield-lost counter ticks live; "How is this calculated?" popover shows
      the formula and its rate inputs (`smoke.spec`)
- [x] "What's YOUR number?" widget computes, rejects garbage, encodes a
      shareable link (`smoke.spec`)
- [x] Rates freshness stamp renders with quiet background revalidation

## Treasury

- [x] Rate environment: bill yield curve labels all six terms; SOFR/EFFR
      tiles show percents, sparklines, and per-figure "as of" stamps
- [x] Ladder builder: drag handles, arrow keys on handles, and percent
      inputs all rebalance to an exact 100% (`smoke.spec` keyboard test)
- [x] Presets (Conservative/Balanced/Maximize yield) animate and rebalance
- [x] Overdraw guardrail disables "Build ladder" with an explanation;
      buffer-floor warning appears below 2× monthly burn
- [x] Build ladder drafts one transfer per rung and lands on /transfers
      with the batch pending approval (`smoke.spec`)

## Transfers

- [x] Queue groups by state-machine status: needs approval / processing /
      settled / rejected & failed
- [x] Dual approval: submitter cannot approve >$100k (disabled button with
      explanation, not hidden); persona switch enables it (`transfers.spec`)
- [x] Approve initiates immediately: row moves optimistically, commits over
      the simulated network, rolls back with an error under `?chaos=1`
- [x] Rejection records a reason and lands in the terminal group
      (`transfers.spec`)
- [x] Transfer sheet: 2:00 PM ET cutoff banner, live expected settlement
      date, dual-approval warning above $100k (`transfers.spec`)
- [x] Detail dialog: timeline timestamps come from the audit log; future
      steps render hollow/pending; terminal failures replace the path
- [x] Detail dialog links to the transfer's audit trail (`activity.spec`)
- [x] Deep link `/transfers?detail=tr:N` opens that transfer's dialog;
      closing strips the param

## Activity (audit trail)

- [x] Every audit event renders: journal entries, transfer transitions, and
      the seed marker — count matches the audit log length
- [x] Virtualized table scrolls smoothly with expanded rows (prefix-sum
      windowing; verified with 129-event trail)
- [x] Filters: account, actor (persona names), type, and inclusive date
      range — composable, URL-addressable, shareable (`activity.spec`)
- [x] Every row expands (click, Enter, or Space) to the balanced journal
      lines — debits and credits per account — or the transfer summary
- [x] Journal entries born from transfers cross-link back to the transfer;
      ref filter (`?ref=tr:N`) shows a dismissible chip (`activity.spec`)
- [x] Export CSV downloads exactly the filtered view: RFC 4180, one line
      per journal line so every export balances (`activity.spec`)
- [x] Empty filter result shows "No events match these filters"

## Golden path (automated end to end, `transfers.spec`)

- [x] Land → live rates render → build a $1.2M six-rung ladder → hit the
      dual-approval wall as Maya → switch to Priya → approve all six →
      advance the demo clock → all six settle, journal entries post,
      T-bill positions open → audit trail shows the full lifecycle →
      settlement entry expands to balanced lines → treasury card reflects
      the opened positions

## Hardening

- [x] Corrupt localStorage blob → recovery card on every ledger surface;
      the broken blob is only discarded when the user clicks reset
      (`hardening.spec`, plus manual check in the browser)
- [x] Full rates outage (source `snapshot`) → amber banner under the top
      bar with the snapshot capture date; hidden for live/mixed
      (`hardening.spec`)
- [x] Demo clock: advance to next event / +1 day / +1 week settle and
      mature exactly what became due; clock never rewinds
- [x] Chart renders "Not enough history to chart yet" instead of an empty
      SVG when the series is too short

## Accessibility

- [x] Keyboard walk of every surface: all interactive elements reachable
      and operable (rows expand with Enter/Space, sliders respond to
      arrows/PageUp/PageDown, dialogs trap and restore focus, Escape closes)
- [x] Visible focus indicators everywhere, using the design system's ring
      (nav, cards, table rows, sliders, inputs, popover triggers)
- [x] Charts: CashChart has role="img" + label + sr-only month-end table;
      yield curve and liquidity timeline are aria-hidden with sr-only table
      twins; sparklines carry value-bearing labels
- [x] Live regions: guardrails and blended yield are aria-live=polite; the
      ticking counter is aria-live=off
- [x] Lighthouse accessibility: **100** on the dashboard

## Mobile (375 px)

- [x] Dashboard: cards stack, hero readable, chart usable
- [x] Activity: date/event/amount columns; actor+type fold into the event
      cell; filters wrap; export reachable
- [x] Transfers: queue and approval actions fully usable
- [x] Ladder builder degrades to inputs-only with a note ("drag-to-allocate
      needs a wider screen"); percent inputs drive the same rebalance;
      liquidity timeline becomes a stacked list
- [x] No horizontal scrolling on any surface

## Performance (production build, Lighthouse mobile emulation)

- [x] Accessibility **100**, CLS ≈ 0, TBT ≤ 120 ms, FCP 0.8 s
- [x] Performance **99** with observed (devtools) throttling; **94** under
      lantern simulation — the simulator re-derives LCP from the script
      graph and discounts the trace's actual first-paint LCP candidate
      (verified in the Chrome trace: single candidate at t+120 ms, never
      invalidated)
- [x] Charts and below-fold widgets (CashChart, YieldLostCounter,
      YourNumber) code-split behind their skeletons via next/dynamic
- [x] Route JS ~287 KB gzipped; no chart library — all charts are
      hand-built SVG, the static ones server-rendered with zero client JS

## Cross-cutting

- [x] Dark and light themes render correctly on every surface; toggle is
      instant, no reload (`smoke.spec`)
- [x] Share page and OG image route work (`smoke.spec`)
- [x] "What's real vs simulated" explainer reachable from the demo badge
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test` (335 unit tests),
      `pnpm test:e2e` (25 e2e tests) all green

---

# Hardening pass — auth, billing, bank, observability (2026-07-18)

The surfaces Prompts 2–8 added, plus the Prompt 10 hardening layer. Run
against the production build with real Clerk/Stripe/Plaid-sandbox/Upstash
keys where noted; items marked with a spec name are asserted on every CI
run (`pnpm test:e2e`, now 41 tests). Unchecked boxes need an environment
with the corresponding keys — re-run this section when they're configured.

## Accounts & auth (Clerk)

- [x] Landing offers sign-in/sign-up doors without gating the demo
      (`auth.spec`)
- [x] `/sign-in` renders the branded auth screen (`auth.spec`)
- [x] `/dashboard` (demo) stays public signed-out; `/app` redirects to
      sign-in (`auth.spec`)
- [ ] Sign up → land in `/app` → create an organization → org appears in
      the switcher and as audit event zero
- [x] Waitlist mode on (Clerk dashboard): sign-up gated, but demo, landing,
      `/share`, and `/waitlist` all reachable signed-out — verified
      2026-07-19: the instance reports `sign_up.mode = "waitlist"` via
      Clerk's frontend API, and `/`, `/dashboard` (Meridian marker present),
      `/share`, `/waitlist` all answer 200 signed-out on prod
- [ ] Session revoked in the Clerk dashboard → next `/app` request
      redirects to sign-in

## Organizations, roles, billing (Stripe)

- [ ] Invite a teammate (viewer) → invite email or in-app pending invite →
      accept with the invited address only; viewer cannot initiate
      transfers or manage billing/bank connections
- [ ] Starter org at 2 seats: third invite refused with the upgrade
      sentence; Growth org invites freely
- [x] Pricing page separates live features from coming soon (`pricing.spec`)
- [ ] Growth checkout (test card) → signed webhook lands → plan flips, one
      `org` audit event, entitlements (export, retention, seats) follow
- [ ] Customer portal cancel → webhook lands → org back on Starter
- [ ] Webhook with a bad signature → 400, no state change

## Bank connections (Plaid sandbox)

- [ ] Connect via Link (sandbox creds) → institution + masked accounts
      listed, "Sandbox" badge visible, first sync lands balances
- [ ] Yield-lost counter and ladder planner compute against real balances;
      planner is planning-only (no execute path) and says so
- [ ] Refresh re-pulls balances/transactions; viewer can refresh but not
      connect/disconnect
- [ ] Disconnect → Plaid `/item/remove` called, ciphertext wiped, history
      retained and labeled revoked
- [ ] `USER_PERMISSION_REVOKED` webhook → connection marked revoked,
      token wiped, without user action
- [ ] Grep the deploy's logs after a failed Plaid call: `error_code` only —
      no token, no request body, no email

## Hardening & observability

- [x] Security headers on every route: CSP (self + Clerk/Plaid/Turnstile),
      HSTS, nosniff, `frame-ancestors 'none'`/`X-Frame-Options: DENY`,
      deny-all Permissions-Policy, no `x-powered-by`
      (`security-headers.spec`)
- [x] The full e2e suite passes with the CSP enforced — no violation on
      any exercised surface (`security-headers.spec` + whole suite)
- [x] Rate limiting fails open without Redis: all suites green with no
      `UPSTASH_*`/`KV_*` env, one `rate_limit_disabled` log line at boot
      (unit-tested; `rate-limit.test.ts`)
- [x] Webhook floods answer 429 with `retry-after` — verified 2026-07-19
      against the provisioned Upstash: 260 POSTs to `/api/webhooks/stripe`
      (dummy Stripe env to pass the 503 config gate; `dev-rate-limit-drill`
      launch config) → exactly 240 through, then straight 429s with
      `retry-after` and structured `rate_limited` warn lines; no
      `rate_limit_disabled` at boot
- [x] With Upstash provisioned: hammer a mutating action past its budget →
      typed "Too many requests" sentence with a retry time, no 500 —
      verified 2026-07-19 (org-switch ping-pong past the 30/min org_write
      budget). First run confirmed enforcement but the switcher swallowed
      the action's error; fixed same day (org-switcher.tsx renders the
      failure sentence as a `role="alert"` bubble) and re-verified:
      sentence shows with the retry time and switching works again once
      the window slides
- [x] Structured logs: every server log line is one JSON object; scrubber
      redacts emails, JWTs, Stripe/Plaid tokens, connection strings, and
      digit runs (unit-tested; `scrub.test.ts`, `logger.test.ts`)
- [ ] Force a server error in production → `request_error` event in Vercel
      Observability with route template, no cookies/headers/PII
- [x] Dependency audit gate in CI (`pnpm audit --prod --audit-level high`)
      — green as of 2026-07-18 (one moderate advisory, below threshold)
- [x] Uptime workflow green on schedule — verified 2026-07-19 (last four
      scheduled runs green; note GitHub stretches the 15-min cron to ~3 h
      between deliveries on this repo)
- [ ] Uptime failure drill (alerts are issue-based as of 2026-07-19): set
      repo var `UPTIME_BASE_URL` to a bogus host, dispatch the workflow,
      watch the `uptime` issue open; restore the var and watch the next
      green run close it
- [x] Analytics is cookieless; tracked URLs carry no query strings; funnel
      events (`demo_opened`, `waitlist_cta_clicked`, `demo_ladder_built`,
      `demo_transfer_approved`) carry no user input, ids, or amounts
      (by construction — `components/analytics.tsx` is the closed event set)
- [ ] After a week of traffic: waitlist conversion (CTA click → `/waitlist`
      view → Clerk signup count) and demo engagement readable in Vercel
      Analytics — the docs/pitch.md traction numbers

# Activation sweep (2026-07-19)

Verification pass over the dormant-until-configured systems (Prompt 11).
Items above that this pass closed carry their own dated notes; this section
records the systems without an existing checkbox.

- [x] FRED_API_KEY set on Vercel (Preview + Production): prod `/api/rates`
      reports `source: "live"` — no snapshot fallback anywhere in the bundle
- [ ] FRED_API_KEY in the Development env and `.env.local` so local dev
      also serves fully live rates (`vercel env add FRED_API_KEY
      development`, then `vercel env pull`) — cosmetic; local falls back to
      `source: "mixed"` by design
- [x] Neon per-PR CI job live (repo secrets added 2026-07-16): on PR #12
      the job created branch `ci/pr-12`, ran 4 integration test files
      green, and the cleanup workflow deleted the branch on close
- [x] Upstash rate limiting: provisioned 2026-07-19 via the Vercel
      Marketplace — `KV_REST_API_*` in all three environments and
      `.env.local`; limiter verified enforcing against the real Redis
      (webhook-flood item above). Deployed environments arm on their next
      deploy — production has not redeployed since provisioning
- [ ] Production Clerk instance: prod currently runs the development
      instance (`pk_test_…`, `winning-python-76.clerk.accounts.dev`) —
      acceptable until the custom domain lands (a Clerk production
      instance requires one), then re-key and re-run the auth section
