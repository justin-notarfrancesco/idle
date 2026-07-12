# Launch checklist

## Before posting anywhere

- [ ] `pnpm build && pnpm test && pnpm test:e2e` green on `main`; production
      deploy matches `main` (`vercel --prod`).
- [ ] Landing page (`/`) loads with no `FRED_API_KEY` drama: rates render,
      the snapshot banner behaves, both CTAs work.
- [ ] Walk the tour as a stranger: `/` → Open the demo → three tour stops →
      approve a transfer → advance the demo clock → watch it settle.
- [ ] **OG image verified in a link-preview debugger.** Paste the production
      URL into [opengraph.xyz](https://www.opengraph.xyz/) (and ideally
      LinkedIn's [Post Inspector](https://www.linkedin.com/post-inspector/)):
      the unfurl must show the `/api/og` card ("$2,000,000 sitting in
      checking forgoes …") with title and description, no 404, no stale
      cache. Check a share link too:
      `https://idle-woad.vercel.app/share?balance=2500000.00`.
- [ ] README renders correctly on GitHub — the mermaid diagram draws, the
      real-vs-simulated table isn't mangled, all relative links resolve.
- [ ] Repo is public, LICENSE present, About blurb + topics set
      (`nextjs`, `typescript`, `fintech`, `treasury`, `demo`).

## Timing

Post the week of an FOMC meeting — rates are in every feed that week, and
"what is your idle cash forgoing at today's rates" rides the news cycle. Next
scheduled meeting: **July 28–29, 2026** (confirm against the
[Fed's calendar](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm)).
Aim for Tuesday–Wednesday morning ET; if the decision day itself is crowded,
the morning after works — coverage peaks, and the demo's live rates will have
just moved.

## Show HN

Suggested title (fits HN's 80 limit):

> Show HN: Idle – treasury automation for startups (live demo, real T-bill rates)

Alternate if that reads awkwardly:

> Show HN: Idle – what your startup's idle cash forgoes, at live T-bill rates

First comment (post immediately, sets the frame): what Idle is building and
what's live today — the interactive demo on a sample company; what's real
(FRED/Treasury data, the yield math) vs simulated (ledger, settlement), the
bigint-cents + `allocate` story, the pure transfer state machine, and an
invitation to break the ladder builder — link `docs/decisions.md` for the
why-questions. Say plainly that real bank connections are in development and
nothing moves real money yet.

## Tweet thread (5 tweets, the yield-lost hook)

1. Your startup has $2M sitting in a checking account earning 0.01%.
   At today's 13-week T-bill rate, that's roughly $75k/year you're choosing
   not to earn. I'm building Idle to fix that — the live demo shows the
   number ticking up: [prod URL]

2. The rates are real — SOFR from FRED, T-bill auctions from the U.S.
   Treasury, fetched server-side and cached. The sample company and its
   ledger are simulated; real bank connections are what we're building. The
   demo says which is which, everywhere, with per-figure "as of" stamps.

3. Fintech UI rule I refuse to break: no floats near money. Every amount is
   integer cents in a `bigint`; splitting $500k across a 6-rung T-bill
   ladder uses largest-remainder allocation, so the rungs sum to the input
   to the cent. Every time. CI enforces 100% coverage on that code.

4. Transfers run a pure state machine — draft → approval (dual above $100k)
   → processing → settled, with a 2 PM ET cutoff. There's a hidden chaos
   mode (`?chaos=1`) that fails 20% of requests to prove a failed request
   can't half-write the books.

5. Built with Next.js (Cache Components), TypeScript strict, Zustand,
   Playwright. Zero API keys to run locally — a checked-in rates snapshot
   backs every upstream. Code + ADRs: [repo URL] — and try typing your own
   balance into "What's YOUR number?"

Attach the OG card or a short screen recording of the yield-lost counter
ticking to tweet 1.

## After posting

- [ ] Watch Vercel logs/analytics for errors under load (the rates cache
      should hold upstream traffic flat regardless of traffic).
- [ ] Stay in the HN thread for the first 2–3 hours — ADR-style answers do
      well there; `docs/decisions.md` is pre-written ammunition.
- [ ] Pin the tweet; add the HN link to the repo About once it has traction.
