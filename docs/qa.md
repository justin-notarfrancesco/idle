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
