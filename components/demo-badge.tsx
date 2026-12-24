"use client";

/**
 * The persistent honesty marker, now also the demo's control panel: a quiet
 * badge in the top bar that opens a menu with (1) the "what's real vs
 * simulated" explainer and (2) time controls — advance the demo clock and
 * watch pending transfers settle, journal entries post, and T-bill positions
 * appear, exactly as the state machine dictates. The jump also writes the
 * skipped days' operating activity (payroll, vendors, revenue) through the
 * store's `advanceDemo`, so a week forward looks like a week of company —
 * not a flat line between settlements. The clock never rewinds, because
 * history that has been written stays written.
 */

import {
  ChevronRightIcon,
  ClockIcon,
  FastForwardIcon,
  InfoIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { TrackedLink } from "@/components/track-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DOCS_URL, WAITLIST_URL } from "@/components/site-footer";
import { useDemoNow } from "@/components/use-demo-clock";
import { useSeedRates } from "@/components/rates-provider";
import {
  selectClockSchedule,
  useLedgerStore,
  type DemoAdvanceReport,
} from "@/lib/ledger";
import { easternInstant } from "@/lib/ledger/calendar";

const DAY_MS = 86_400_000;

/** "Fri, Jul 10, 2026, 1:58:12 PM ET" — the demo clock, seconds and all. */
// Date and time joined by hand — ICU's date-time glue varies between server
// and browser (see the note in as-of.tsx).
function formatClock(now: Date): string {
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);
  return `${date}, ${time} ET`;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(`${iso}T00:00:00Z`));
}

function describeReport(report: DemoAdvanceReport): string {
  const settled = report.settledTransferIds.length;
  const matured = report.maturedPositionIds.length;
  const activity = report.activityEntryCount;
  if (settled === 0 && matured === 0 && activity === 0) return "Nothing was due yet.";
  const parts: string[] = [];
  if (settled > 0) parts.push(`settled ${settled} transfer${settled === 1 ? "" : "s"}`);
  if (matured > 0) parts.push(`matured ${matured} T-bill${matured === 1 ? "" : "s"}`);
  if (activity > 0) {
    parts.push(`posted ${activity} entr${activity === 1 ? "y" : "ies"} of day-to-day activity`);
  }
  const sentence = parts.join(" · ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[min(85dvh,40rem)] max-w-md flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>About this demo</DialogTitle>
          <DialogDescription>
            This demo runs on a sample ledger with real market rates — moving
            real money is what Idle is building. Here is exactly where the
            line sits today.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-4 flex flex-col gap-4 overflow-y-auto px-4 text-sm">
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">Real: the market data</h3>
            <p className="text-muted-foreground">
              Interest rates are real public data — SOFR and the effective fed
              funds rate from FRED, T-bill auction results and the daily yield
              curve from the U.S. Treasury. They are fetched server-side and
              cached for up to six hours. Each figure shows its own
              &ldquo;as of&rdquo; date and is marked when it is out of date.
            </p>
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">Simulated: everything else</h3>
            <p className="text-muted-foreground">
              Meridian Robotics is a sample company. Its accounts, balances,
              transfers, and T-bill positions come from a deterministic
              double-entry ledger seeded in your browser and stored locally —
              about six months of plausible startup history, priced from the
              real rates above. Nothing leaves your machine, and no real
              accounts exist.{" "}
              <TrackedLink
                href={WAITLIST_URL}
                event="waitlist_cta_clicked"
                eventLocation="demo_badge"
                className="underline underline-offset-4 hover:text-foreground"
              >
                Sign up for early access
              </TrackedLink>{" "}
              to connect real accounts when that ships.
            </p>
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">The demo clock</h3>
            <p className="text-muted-foreground">
              Settlement takes real banking days, so the badge menu has time
              controls: advancing the clock settles due transfers, posts their
              journal entries, and matures T-bills — through the same state
              machine, never by shortcut. It also simulates the days you skip:
              payroll runs, vendors bill, and revenue lands, so the books keep
              living. The clock only moves forward.
            </p>
          </section>
          <section className="flex flex-col gap-1.5">
            <h3 className="font-medium">The fine print</h3>
            <p className="text-muted-foreground">
              This demo moves no real money — Idle does not yet hold, move, or
              invest customer funds — and nothing in it is investment advice.
              Idle is not affiliated with, or endorsed by, any institution
              mentioned — including the Federal Reserve Bank of
              St.&nbsp;Louis (FRED) and the U.S. Treasury, whose public data it
              consumes. Read how it&apos;s built in the{" "}
              <Link
                href={DOCS_URL}
                className="underline underline-offset-4 hover:text-foreground"
              >
                docs
              </Link>
              .
            </p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DemoBadge() {
  const rates = useSeedRates();
  // The badge reads the store but never seeds it — every page inside the
  // shell hydrates the ledger; until one has, the controls are dormant.
  const seeded = useLedgerStore((state) => state.seededAt !== null);
  const clockOffsetMs = useLedgerStore((state) => state.clockOffsetMs);
  const transfers = useLedgerStore((state) => state.transfers);
  const positions = useLedgerStore((state) => state.positions);
  const now = useDemoNow(seeded);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [report, setReport] = useState<string | null>(null);

  const schedule = useMemo(
    () => selectClockSchedule({ transfers, positions }),
    [transfers, positions],
  );
  const nextEvent = schedule[0];
  const daysAdvanced = Math.round(clockOffsetMs / DAY_MS);

  function advanceBy(ms: number): void {
    const outcome = useLedgerStore.getState().advanceDemo(ms, rates);
    setReport(describeReport(outcome));
  }

  function advanceToNextEvent(): void {
    if (nextEvent === undefined) return;
    const state = useLedgerStore.getState();
    // Land just after the banking day's events (settlement 4:30 PM,
    // maturity 9:05 AM); if the date already arrived, a zero advance still
    // processes everything due.
    const target = easternInstant(nextEvent.date, "17:00").getTime();
    advanceBy(Math.max(0, target - (Date.now() + state.clockOffsetMs)));
  }

  return (
    <>
      <Popover>
        <PopoverTrigger
          data-testid="demo-badge"
          className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 text-xs text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <InfoIcon className="size-3" />
          <span className="max-sm:hidden">
            Demo — simulated ledger, real market rates
            {daysAdvanced > 0 && (
              <span className="text-chart-1"> · +{daysAdvanced}d</span>
            )}
          </span>
          <span className="sm:hidden">Demo</span>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-0">
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            data-testid="about-demo"
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-t-md px-4 py-3 text-left text-sm transition-colors hover:bg-muted"
          >
            <span className="flex items-center gap-2">
              <InfoIcon className="size-3.5 text-muted-foreground" />
              What&apos;s real vs simulated
            </span>
            <ChevronRightIcon className="size-3.5 text-muted-foreground" />
          </button>
          <Separator />
          <div className="flex flex-col gap-3 px-4 py-3">
            <div className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ClockIcon className="size-3" /> Time controls
              </span>
              <span className="text-sm tabular-nums" data-testid="demo-clock">
                {now === null ? "—" : formatClock(now)}
              </span>
              {daysAdvanced > 0 && (
                <span className="text-xs text-muted-foreground">
                  Demo clock is {daysAdvanced} day{daysAdvanced === 1 ? "" : "s"} ahead
                  of real time. It never rewinds — reload with a cleared ledger to
                  start over.
                </span>
              )}
            </div>

            {nextEvent !== undefined ? (
              <p className="text-xs text-muted-foreground" data-testid="next-event">
                Next: {schedule.filter((e) => e.date === nextEvent.date).length} event
                {schedule.filter((e) => e.date === nextEvent.date).length === 1
                  ? ""
                  : "s"}{" "}
                on {formatDate(nextEvent.date)} —{" "}
                {nextEvent.kind === "settlement" ? "a transfer settles" : "a T-bill matures"}
                {schedule.filter((e) => e.date === nextEvent.date).length > 1 && ", …"}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="next-event">
                Nothing is pending — initiate a transfer or build a ladder, then
                advance time to watch it settle.
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                onClick={advanceToNextEvent}
                disabled={!seeded || nextEvent === undefined}
                data-testid="time-advance-next"
              >
                <FastForwardIcon data-icon="inline-start" /> Advance to next event
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => advanceBy(DAY_MS)}
                disabled={!seeded}
                data-testid="time-advance-day"
              >
                +1 day
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => advanceBy(7 * DAY_MS)}
                disabled={!seeded}
                data-testid="time-advance-week"
              >
                +1 week
              </Button>
            </div>

            {report !== null && (
              <p aria-live="polite" className="text-xs" data-testid="time-report">
                {report}
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>
      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
