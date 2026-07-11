"use client";

/**
 * The T-bill ladder builder — the Treasury page's centerpiece interaction.
 *
 * The user chooses an amount of Operating cash and splits it across the six
 * bill terms on a maturity timeline. Every rung has three equivalent
 * controls: a draggable handle (pointer/touch), arrow keys on that same
 * handle (it is a real `role="slider"`), and a plain percent input below the
 * timeline. All three funnel into one place — `rebalanceWeights` — so the
 * invariants (integer weights, sum exactly 100) hold no matter which input
 * moved. Dollar amounts come from `planLadder`, which splits through
 * lib/money's `allocate`, so the rungs always sum to the input to the cent.
 *
 * "Build ladder" drafts and submits one transfer per rung through the real
 * state machine (Operating → Treasury), each carrying its bill intent — the
 * term, CUSIP, and face value the settlement will turn into a position —
 * then routes to the Transfers page where the approval workflow takes over.
 */

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlertIcon } from "lucide-react";
import { LedgerRecoveryCard } from "@/components/ledger-recovery";
import { MoneyText } from "@/components/money-text";
import { usePersona } from "@/components/personas";
import { useLedger } from "@/components/use-ledger";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  LADDER_PRESETS,
  ladderGuardrails,
  monthlyBurnCents,
  planLadder,
  presetWeights,
  rebalanceWeights,
  type LadderPlan,
  type LadderPresetId,
  type LadderWeights,
} from "@/lib/analysis";
import { TERM_DAYS, demoNow, selectBalances, type SeedRates } from "@/lib/ledger";
import { easternDate } from "@/lib/ledger/calendar";
import {
  formatCents,
  formatMoneyCompact,
  money,
  moneyFromString,
} from "@/lib/money";
import { BILL_TERMS, type BillTerm } from "@/lib/rates/types";
import { cn } from "@/lib/utils";

const TERM_LABEL: Record<BillTerm, string> = {
  "4-week": "4w",
  "8-week": "8w",
  "13-week": "13w",
  "17-week": "17w",
  "26-week": "26w",
  "52-week": "52w",
};

/** Horizontal position of a term on the shared maturity axis, in [0, 1]. */
const MAX_DAYS = TERM_DAYS["52-week"];
const frac = (term: BillTerm): number => TERM_DAYS[term] / MAX_DAYS;

/** "2026-08-07" → "Aug 7" (dates are UTC-midnight ISO strings). */
function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

type ParsedAmount =
  | { readonly state: "empty" }
  | { readonly state: "invalid" }
  | { readonly state: "ok"; readonly cents: bigint };

function parseAmount(input: string): ParsedAmount {
  if (input.trim() === "") return { state: "empty" };
  try {
    const amount = moneyFromString(input);
    return amount.cents < 0n ? { state: "invalid" } : { state: "ok", cents: amount.cents };
  } catch {
    return { state: "invalid" };
  }
}

/** Whole-dollar grouping for prefilling the amount input ("1,250,000"). */
function inputDollars(cents: bigint): string {
  return (cents / 100n).toLocaleString("en-US");
}

/** How long the preset animation runs; must match the transition classes. */
const PRESET_ANIMATION_MS = 500;

export function TBillLadder({ rates }: { rates: SeedRates }) {
  const router = useRouter();
  const { state, ready, health, recover } = useLedger(rates);
  const persona = usePersona();
  const [amountInput, setAmountInput] = useState<string | null>(null);
  const [weights, setWeights] = useState<LadderWeights>(() =>
    presetWeights("balanced", rates.auctions),
  );
  // Preset clicks enable a CSS transition on the bars/handles for one beat;
  // dragging keeps it off so the handle tracks the pointer 1:1.
  const [animating, setAnimating] = useState(false);
  const animationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRef = useRef<{ term: BillTerm; rect: DOMRect } | null>(null);
  const barAreaRef = useRef<HTMLDivElement>(null);

  const derived = useMemo(() => {
    // Gated on hydration, so the clock is only read client-side — never
    // during prerender (the same discipline as the dashboard).
    if (!ready || state.seededAt === null) return null;
    const todayET = easternDate(new Date());
    const operatingCents = selectBalances(state).operating;
    const burnCents = monthlyBurnCents(state.entries, todayET);
    // Suggested starting amount: what the buffer doesn't need, rounded down
    // to a whole $1,000. The user can always type over it.
    let suggestedCents = operatingCents - 2n * burnCents;
    if (suggestedCents < 0n) suggestedCents = 0n;
    suggestedCents -= suggestedCents % 100_000n;
    return { todayET, operatingCents, burnCents, suggestedCents };
  }, [ready, state]);

  const effectiveInput =
    amountInput ?? (derived === null ? "" : inputDollars(derived.suggestedCents));
  const parsed = parseAmount(effectiveInput);
  const totalCents = parsed.state === "ok" ? parsed.cents : 0n;

  const plan: LadderPlan = useMemo(
    () =>
      derived === null
        ? { rungs: [], totalAllocatedCents: 0n, totalEarningsCents: 0n, blendedYieldPct: null }
        : planLadder({
            totalCents,
            weights,
            auctions: rates.auctions,
            purchaseDate: derived.todayET,
          }),
    [derived, totalCents, weights, rates.auctions],
  );
  const allocatedByTerm = useMemo(() => {
    const map = Object.fromEntries(BILL_TERMS.map((t) => [t, 0n])) as Record<
      BillTerm,
      bigint
    >;
    for (const rung of plan.rungs) map[rung.term] = rung.allocatedCents;
    return map;
  }, [plan]);

  const guardrails =
    derived === null
      ? null
      : ladderGuardrails(derived.operatingCents, totalCents, derived.burnCents);

  function stopAnimation() {
    if (animationTimer.current !== null) clearTimeout(animationTimer.current);
    animationTimer.current = null;
    setAnimating(false);
  }

  function applyPreset(id: LadderPresetId) {
    if (animationTimer.current !== null) clearTimeout(animationTimer.current);
    setAnimating(true);
    setWeights(presetWeights(id, rates.auctions));
    animationTimer.current = setTimeout(() => {
      animationTimer.current = null;
      setAnimating(false);
    }, PRESET_ANIMATION_MS);
  }

  const setRung = (term: BillTerm, target: number) =>
    setWeights((w) => rebalanceWeights(w, term, target));

  // --- drag ------------------------------------------------------------------

  function onHandlePointerDown(e: React.PointerEvent<HTMLElement>, term: BillTerm) {
    const area = barAreaRef.current;
    if (area === null) return;
    stopAnimation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is an enhancement (drag keeps tracking outside the handle);
      // without it the drag still works while the pointer stays on-handle.
    }
    dragRef.current = { term, rect: area.getBoundingClientRect() };
    e.preventDefault();
  }

  function onHandlePointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (drag === null) return;
    const pct = ((drag.rect.bottom - e.clientY) / drag.rect.height) * 100;
    setRung(drag.term, pct);
  }

  function onHandlePointerUp() {
    dragRef.current = null;
  }

  // --- keyboard (the drag's non-pointer equivalent) ---------------------------

  function onHandleKeyDown(e: React.KeyboardEvent<HTMLElement>, term: BillTerm) {
    const steps: Record<string, number> = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: 10,
      PageDown: -10,
    };
    let target: number;
    if (e.key in steps) target = weights[term] + steps[e.key];
    else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = 100;
    else return;
    e.preventDefault();
    stopAnimation();
    setRung(term, target);
  }

  // --- build -----------------------------------------------------------------

  const [buildError, setBuildError] = useState<string | null>(null);
  const canBuild =
    derived !== null &&
    guardrails !== null &&
    !guardrails.exceedsBalance &&
    parsed.state === "ok" &&
    plan.rungs.length > 0;

  function buildLadder() {
    if (!canBuild) return;
    const instant = demoNow(state);
    for (const rung of plan.rungs) {
      const created = state.createTransfer(
        {
          fromAccountId: "operating",
          toAccountId: "treasury",
          amountCents: rung.allocatedCents,
          memo: `T-bill ladder — ${rung.term} ${rung.cusip}: face ${formatCents(rung.faceValueCents)} at ${rung.investmentRatePct}%`,
          bill: {
            term: rung.term,
            cusip: rung.cusip,
            faceValueCents: rung.faceValueCents,
            discountRate: rung.discountRatePct,
            investmentRate: rung.investmentRatePct,
          },
        },
        { actor: persona.email, now: instant },
      );
      if (!created.ok) {
        setBuildError(`Could not draft the ${rung.term} transfer (${created.error.code})`);
        return;
      }
      const submitted = state.advanceTransfer(created.value.transfer.id, "submit", {
        actor: persona.email,
        now: instant,
      });
      if (!submitted.ok) {
        setBuildError(
          `Could not submit the ${rung.term} transfer (${submitted.error.code})`,
        );
        return;
      }
    }
    router.push("/transfers");
  }

  const moveTransition = animating
    ? "transition-[height,bottom] duration-500 ease-out"
    : undefined;

  if (health === "corrupt") {
    return <LedgerRecoveryCard onReset={recover} />;
  }

  return (
    <Card data-testid="tbill-ladder">
      <CardHeader>
        <CardTitle>Build a T-bill ladder</CardTitle>
        <CardDescription>
          Split idle operating cash across the six bill maturities, priced from
          each term&apos;s latest auction. Drag a handle, use arrow keys on it,
          or type a percentage — same result.
        </CardDescription>
      </CardHeader>

      {derived === null || guardrails === null ? (
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-9 w-full max-w-md" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      ) : (
        <>
          <CardContent className="flex flex-col gap-5">
            {/* Amount + presets */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] text-muted-foreground">
                  Amount to invest
                </span>
                <div className="flex items-center gap-2">
                  <span aria-hidden className="text-sm text-muted-foreground">
                    $
                  </span>
                  <input
                    value={effectiveInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    inputMode="decimal"
                    aria-invalid={
                      parsed.state === "invalid" || guardrails.exceedsBalance
                    }
                    aria-describedby="ladder-guardrails"
                    data-testid="ladder-amount"
                    className="h-9 w-44 rounded-md border bg-transparent px-3 text-sm tabular-nums shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-negative"
                  />
                  <span className="text-xs text-muted-foreground">
                    of <MoneyText cents={derived.operatingCents} className="text-current" />{" "}
                    operating
                  </span>
                </div>
              </label>

              <div
                role="group"
                aria-label="Preset strategies"
                className="flex flex-wrap gap-1.5"
              >
                {LADDER_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    variant="outline"
                    size="sm"
                    title={preset.description}
                    onClick={() => applyPreset(preset.id)}
                    data-testid={`preset-${preset.id}`}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Allocation timeline. On phones the six handles collide on the
                short end of the maturity axis, so the slider surface hides
                and the percent inputs below carry the interaction alone —
                they funnel into the same rebalance. */}
            <div>
              <p className="text-xs text-muted-foreground sm:hidden">
                Drag-to-allocate needs a wider screen — set each rung&apos;s
                percentage below instead.
              </p>
              <div
                className="relative h-52 select-none max-sm:hidden"
                data-testid="ladder-timeline"
              >
                <div
                  ref={barAreaRef}
                  className="absolute inset-x-4 top-3 bottom-11 sm:inset-x-8"
                >
                  {BILL_TERMS.map((term) => {
                    const weight = weights[term];
                    return (
                      <div
                        key={term}
                        className="absolute bottom-0 h-full w-10 -translate-x-1/2"
                        style={{ left: `${frac(term) * 100}%` }}
                      >
                        <div
                          aria-hidden
                          className={cn(
                            "absolute inset-x-2.5 bottom-0 rounded-t-sm bg-chart-1/15 ring-1 ring-chart-1/25 ring-inset sm:inset-x-1.5",
                            moveTransition,
                          )}
                          style={{ height: `${weight}%` }}
                        />
                        <div
                          role="slider"
                          tabIndex={0}
                          aria-label={`${term} bill allocation`}
                          aria-orientation="vertical"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={weight}
                          aria-valuetext={`${weight}% — ${formatCents(allocatedByTerm[term])}`}
                          data-testid={`handle-${term}`}
                          onPointerDown={(e) => onHandlePointerDown(e, term)}
                          onPointerMove={onHandlePointerMove}
                          onPointerUp={onHandlePointerUp}
                          onPointerCancel={onHandlePointerUp}
                          onKeyDown={(e) => onHandleKeyDown(e, term)}
                          className={cn(
                            "absolute left-1/2 size-5 -translate-x-1/2 translate-y-1/2 cursor-grab touch-none rounded-full border-2 border-chart-1 bg-card shadow-sm outline-none",
                            "hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing",
                            moveTransition,
                          )}
                          style={{ bottom: `${weight}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Maturity axis */}
                <div aria-hidden className="absolute inset-x-0 bottom-11 border-t" />
                <div aria-hidden className="absolute inset-x-4 bottom-0 top-auto sm:inset-x-8">
                  {BILL_TERMS.map((term) => (
                    <div
                      key={term}
                      className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center gap-0.5"
                      style={{ left: `${frac(term) * 100}%` }}
                    >
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {TERM_LABEL[term]}
                      </span>
                      <span className="text-[10px] tabular-nums text-muted-foreground/70">
                        {weights[term]}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* The plain-input equivalent of every handle */}
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {BILL_TERMS.map((term) => {
                  const auction = rates.auctions.find((a) => a.term === term);
                  return (
                    <RungField
                      key={term}
                      term={term}
                      weight={weights[term]}
                      allocatedCents={allocatedByTerm[term]}
                      ratePct={auction?.investmentRate}
                      onCommit={(value) => {
                        stopAnimation();
                        setRung(term, value);
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Live feedback */}
            <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">Blended yield</span>
                <span
                  aria-live="polite"
                  className="text-lg font-semibold tabular-nums"
                  data-testid="blended-yield"
                >
                  {plan.blendedYieldPct === null ? "—" : `${plan.blendedYieldPct}%`}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  weighted investment rate (BEY)
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">
                  Projected earnings
                </span>
                <span className="text-lg font-semibold tabular-nums" data-testid="projected-earnings">
                  <MoneyText cents={plan.totalEarningsCents} />
                </span>
                <span className="text-[11px] text-muted-foreground">
                  across {plan.rungs.length} rung{plan.rungs.length === 1 ? "" : "s"},
                  held to maturity
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">
                  Operating after
                </span>
                <span
                  className={cn(
                    "text-lg font-semibold tabular-nums",
                    guardrails.exceedsBalance && "text-negative",
                  )}
                  data-testid="operating-after"
                >
                  <MoneyText cents={guardrails.remainingCents} className="text-current" />
                </span>
                <span className="text-[11px] text-muted-foreground">
                  buffer floor <MoneyText cents={guardrails.bufferCents} compact className="text-current" />{" "}
                  (2× monthly burn)
                </span>
              </div>
            </div>

            {/* Guardrails */}
            <div id="ladder-guardrails" aria-live="polite" className="min-h-5 text-[13px]">
              {parsed.state === "invalid" && (
                <p className="text-muted-foreground">
                  Enter a dollar amount, like 2,500,000
                </p>
              )}
              {guardrails.exceedsBalance && (
                <p className="flex items-start gap-1.5 text-negative" data-testid="guardrail-balance">
                  <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    That is more than the{" "}
                    <MoneyText cents={derived.operatingCents} className="text-current" /> in
                    Operating — a ladder can&apos;t overdraw the account.
                  </span>
                </p>
              )}
              {guardrails.breachesBuffer && (
                <p
                  className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400"
                  data-testid="guardrail-buffer"
                >
                  <TriangleAlertIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    This leaves{" "}
                    <MoneyText cents={guardrails.remainingCents} className="text-current" /> in
                    Operating — below 2× monthly burn (
                    <MoneyText cents={derived.burnCents} compact className="text-current" />
                    /mo from the last 90 days). You can still build it.
                  </span>
                </p>
              )}
              {buildError !== null && <p className="text-negative">{buildError}</p>}
            </div>

            {/* Liquidity view: when the cash comes back */}
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">
                Cash back at maturity
              </span>
              {plan.rungs.length === 0 ? (
                <p className="flex h-24 items-center text-[13px] text-muted-foreground">
                  Allocate an amount to see when you regain access to it.
                </p>
              ) : (
                <LiquidityTimeline plan={plan} todayET={derived.todayET} />
              )}
            </div>
          </CardContent>

          <CardFooter className="justify-end">
            <Button
              onClick={buildLadder}
              disabled={!canBuild}
              data-testid="build-ladder"
            >
              Build ladder — submit {plan.rungs.length || "the"} transfer
              {plan.rungs.length === 1 ? "" : "s"} for approval
            </Button>
          </CardFooter>
        </>
      )}
    </Card>
  );
}

/**
 * The typed twin of a handle: a percent input that commits on every valid
 * keystroke. It keeps the raw string while focused so backspacing to empty
 * doesn't snap to "0" mid-edit, then re-syncs with the weight on blur.
 */
function RungField({
  term,
  weight,
  allocatedCents,
  ratePct,
  onCommit,
}: {
  term: BillTerm;
  weight: number;
  allocatedCents: bigint;
  ratePct: string | undefined;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-muted-foreground">
        {TERM_LABEL[term]}
        {ratePct !== undefined && (
          <span className="text-muted-foreground/70"> · {ratePct}%</span>
        )}
      </span>
      <div className="relative">
        <input
          value={draft ?? String(weight)}
          onChange={(e) => {
            setDraft(e.target.value);
            const value = Number(e.target.value);
            if (e.target.value.trim() !== "" && Number.isFinite(value)) {
              onCommit(value);
            }
          }}
          onBlur={() => setDraft(null)}
          inputMode="numeric"
          aria-label={`${term} bill allocation percent`}
          data-testid={`input-${term}`}
          className="h-8 w-full rounded-md border bg-transparent pr-6 pl-2 text-sm tabular-nums shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <span
          aria-hidden
          className="absolute top-1/2 right-2 -translate-y-1/2 text-xs text-muted-foreground"
        >
          %
        </span>
      </div>
      <span className="text-[11px] tabular-nums text-muted-foreground">
        <MoneyText cents={allocatedCents} compact className="text-current" />
      </span>
    </label>
  );
}

const LT_W = 700;
const LT_H = 96;
const LT_AXIS_Y = 58;

/**
 * "You'll have access to $X on <date>" on the same maturity axis as the
 * allocation above it. Pure SVG with an sr-only table twin, the same pattern
 * as YieldCurveMini.
 */
function LiquidityTimeline({ plan, todayET }: { plan: LadderPlan; todayET: string }) {
  const x = (term: BillTerm) => 24 + (LT_W - 48) * frac(term);
  return (
    <>
      {/* Decorative to assistive tech — the sr-only table below is the data.
          Hidden on phones, where its six labels overlap; the visible list
          below takes over there. */}
      <svg
        viewBox={`0 0 ${LT_W} ${LT_H}`}
        className="h-auto w-full max-sm:hidden"
        aria-hidden="true"
        data-testid="liquidity-timeline"
      >
        <line
          x1={12}
          x2={LT_W - 12}
          y1={LT_AXIS_Y}
          y2={LT_AXIS_Y}
          className="stroke-border"
          strokeWidth={1}
        />
        {/* Today */}
        <g>
          <line
            x1={16}
            x2={16}
            y1={LT_AXIS_Y - 5}
            y2={LT_AXIS_Y + 5}
            className="stroke-muted-foreground"
            strokeWidth={1.5}
          />
          <text
            x={16}
            y={LT_AXIS_Y + 18}
            textAnchor="start"
            className="fill-muted-foreground text-[10px]"
          >
            today
          </text>
        </g>
        {plan.rungs.map((rung) => {
          const cx = x(rung.term);
          const anchor = rung.term === "52-week" ? "end" : "middle";
          const tx = rung.term === "52-week" ? cx + 8 : cx;
          return (
            <g key={rung.term}>
              <circle
                cx={cx}
                cy={LT_AXIS_Y}
                r={4}
                className="fill-chart-1 stroke-card"
                strokeWidth={1.5}
              />
              <text
                x={tx}
                y={LT_AXIS_Y - 24}
                textAnchor={anchor}
                className="fill-foreground text-[11px] font-medium"
              >
                {formatMoneyCompact(money(rung.faceValueCents))}
              </text>
              <text
                x={tx}
                y={LT_AXIS_Y - 11}
                textAnchor={anchor}
                className="fill-positive text-[9px]"
              >
                +{formatMoneyCompact(money(rung.earningsCents))} earned
              </text>
              <text
                x={tx}
                y={LT_AXIS_Y + 18}
                textAnchor={anchor}
                className="fill-muted-foreground text-[10px]"
              >
                {shortDate(rung.maturityDate)}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Phone-sized twin of the SVG: same facts, stacked. */}
      <ul className="flex flex-col gap-1 sm:hidden" aria-hidden="true">
        {plan.rungs.map((rung) => (
          <li
            key={rung.term}
            className="flex items-baseline justify-between gap-2 text-xs"
          >
            <span className="text-muted-foreground">
              {shortDate(rung.maturityDate)} · {TERM_LABEL[rung.term]}
            </span>
            <span className="tabular-nums">
              {formatMoneyCompact(money(rung.faceValueCents))}{" "}
              <span className="text-positive">
                +{formatMoneyCompact(money(rung.earningsCents))}
              </span>
            </span>
          </li>
        ))}
      </ul>

      {/* The timeline, reachable without eyes on the SVG. (The wrapper div
          takes the sr-only clipping — a table treats width:1px as a minimum
          and would widen the page.) */}
      <div className="sr-only">
        <table>
          <caption>Cash returned at each maturity, from today {todayET}</caption>
          <thead>
            <tr>
              <th scope="col">Term</th>
              <th scope="col">Maturity date</th>
              <th scope="col">Cash back</th>
              <th scope="col">Of which earnings</th>
            </tr>
          </thead>
          <tbody>
            {plan.rungs.map((rung) => (
              <tr key={rung.term}>
                <td>{rung.term}</td>
                <td>{rung.maturityDate}</td>
                <td>{formatCents(rung.faceValueCents)}</td>
                <td>{formatCents(rung.earningsCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
