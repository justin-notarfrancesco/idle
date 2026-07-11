"use client";

/**
 * The self-guiding 3-step tour: see live rates → build a ladder → approve
 * and settle. A slim strip under the top bar on every app page; steps check
 * themselves off as their page is visited (or their link is clicked, for
 * the in-page ladder anchor), and dismissal is permanent.
 *
 * localStorage is the source of truth, read through `useSyncExternalStore`:
 * writes go to storage and announce themselves; the subscription delivers
 * the re-render. The server snapshot is "dismissed", so SSR and hydration
 * render nothing and the strip appears only once the stored state has been
 * read — the acceptable cost of never flashing a dismissed tour.
 */

import { CheckIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "idle-tour";
const CHANGE_EVENT = "idle-tour-change";

type StepId = "rates" | "ladder" | "settle";

const STEPS: readonly {
  id: StepId;
  label: string;
  href: string;
  /** Marks the step done when the pathname lands here (ladder is click-only). */
  path?: string;
}[] = [
  { id: "rates", label: "See live rates", href: "/treasury", path: "/treasury" },
  { id: "ladder", label: "Build a T-bill ladder", href: "/treasury#ladder" },
  { id: "settle", label: "Approve and settle", href: "/transfers", path: "/transfers" },
];

interface TourState {
  readonly dismissed: boolean;
  readonly done: readonly StepId[];
}

/** What the server (and a client with unreadable storage) renders: nothing. */
const HIDDEN: TourState = Object.freeze({ dismissed: true, done: [] });

function parseStored(raw: string | null): TourState {
  if (raw === null) return { dismissed: false, done: [] };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null) {
      const candidate = parsed as { dismissed?: unknown; done?: unknown };
      return {
        dismissed: candidate.dismissed === true,
        done: Array.isArray(candidate.done)
          ? candidate.done.filter((id): id is StepId =>
              STEPS.some((step) => step.id === id),
            )
          : [],
      };
    }
  } catch {
    // Garbage in storage means a fresh tour, never a crash.
  }
  return { dismissed: false, done: [] };
}

// Snapshot cache keyed on the raw string, so getSnapshot is referentially
// stable between writes (useSyncExternalStore requires it).
let cachedRaw: string | null = null;
let cachedState: TourState | null = null;

function getSnapshot(): TourState {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return HIDDEN;
  }
  if (cachedState === null || raw !== cachedRaw) {
    cachedRaw = raw;
    cachedState = parseStored(raw);
  }
  return cachedState;
}

function getServerSnapshot(): TourState {
  return HIDDEN;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function write(state: TourState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage may be full or blocked; the tour just won't stick.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function markDone(id: StepId): void {
  const current = getSnapshot();
  if (current.dismissed || current.done.includes(id)) return;
  write({ ...current, done: [...current.done, id] });
}

export function DemoTour() {
  const pathname = usePathname();
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // Visiting a step's page completes it, however the visitor got there —
  // an external-system write; the subscription delivers the re-render.
  useEffect(() => {
    const arrived = STEPS.find((step) => step.path === pathname);
    if (arrived !== undefined) markDone(arrived.id);
  }, [pathname]);

  if (state.dismissed) return null;

  return (
    <div
      data-testid="demo-tour"
      className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2 text-xs md:px-6"
    >
      <span className="font-medium text-muted-foreground max-sm:hidden">
        New here? Three stops:
      </span>
      <ol className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {STEPS.map((step, index) => {
          const done = state.done.includes(step.id);
          return (
            <li key={step.id} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  "inline-flex size-4 items-center justify-center rounded-full border text-[10px] tabular-nums",
                  done
                    ? "border-transparent bg-chart-1 text-white"
                    : "text-muted-foreground",
                )}
              >
                {done ? <CheckIcon className="size-2.5" /> : index + 1}
              </span>
              <Link
                href={step.href}
                data-testid={`tour-step-${step.id}`}
                onClick={() => markDone(step.id)}
                className={cn(
                  "rounded underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50",
                  done ? "text-muted-foreground line-through" : "text-foreground",
                )}
              >
                {step.label}
              </Link>
            </li>
          );
        })}
      </ol>
      <Button
        variant="ghost"
        size="icon-xs"
        className="ml-auto"
        aria-label="Dismiss tour"
        data-testid="tour-dismiss"
        onClick={() => write({ ...getSnapshot(), dismissed: true })}
      >
        <XIcon />
      </Button>
    </div>
  );
}
