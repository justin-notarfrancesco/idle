"use client";

/**
 * "What's YOUR number?" — the share hook. Type a cash balance, see what it
 * forgoes in a year at the latest 13-week bill rate, copy a link that reproduces
 * the figure (the balance rides in the URL; the /share page re-derives the
 * number at current rates and carries the OG image).
 *
 * Input goes through `moneyFromString` — the same constructor as every other
 * amount in the app — so garbage is rejected by the money layer, not by an
 * ad-hoc regex here. Parse failures show a quiet hint and never clear what
 * the user typed.
 *
 * The input is uncontrolled on purpose. It is server-rendered, so on a slow
 * connection people type before React hydrates; a controlled input would be
 * reset to its initial value at that point, silently erasing the balance.
 * Instead the DOM keeps the text and the mount effect picks it up.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckIcon, LinkIcon } from "lucide-react";
import { formatAsOf } from "@/components/as-of";
import { MoneyText } from "@/components/money-text";
import { Button } from "@/components/ui/button";
import {
  CHECKING_APY_PCT,
  annualizedYieldLost,
  type BillYield,
} from "@/lib/analysis";
import { moneyFromString, toDecimalString, type Money } from "@/lib/money";

type Parsed =
  | { readonly state: "empty" }
  | { readonly state: "invalid"; readonly hint: string }
  | { readonly state: "ok"; readonly amount: Money };

function parseBalance(input: string): Parsed {
  if (input.trim() === "") return { state: "empty" };
  let amount: Money;
  try {
    amount = moneyFromString(input);
  } catch {
    return { state: "invalid", hint: "Enter a dollar amount, like 2,500,000" };
  }
  if (amount.cents <= 0n) {
    return { state: "invalid", hint: "Enter an amount above zero" };
  }
  return { state: "ok", amount };
}

export function YourNumber({
  bill,
  stale = false,
  initialInput = "",
}: {
  bill: BillYield;
  /** The auction behind `bill` is out of date: show when it was held. */
  stale?: boolean;
  /** Prefill (the /share page passes the balance from the URL). */
  initialInput?: string;
}) {
  const [input, setInput] = useState(initialInput);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Adopt whatever was typed before hydration.
  useEffect(() => {
    if (inputRef.current !== null) setInput(inputRef.current.value);
  }, []);

  const parsed = useMemo(() => parseBalance(input), [input]);

  const lostCents =
    parsed.state === "ok"
      ? annualizedYieldLost(parsed.amount.cents, {
          billYieldPct: bill.beyPct,
          checkingYieldPct: CHECKING_APY_PCT,
        })
      : null;

  async function copyLink() {
    if (parsed.state !== "ok") return;
    const url = new URL("/share", window.location.origin);
    url.searchParams.set("balance", toDecimalString(parsed.amount));
    await navigator.clipboard.writeText(url.toString());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-muted-foreground">
          Cash sitting in checking
        </span>
        <div className="flex items-center gap-2">
          <span aria-hidden className="text-sm text-muted-foreground">
            $
          </span>
          <input
            ref={inputRef}
            defaultValue={initialInput}
            onChange={(e) => setInput(e.target.value)}
            inputMode="decimal"
            placeholder="2,500,000"
            aria-invalid={parsed.state === "invalid"}
            aria-describedby="your-number-hint"
            data-testid="your-number-input"
            className="h-9 w-full max-w-56 rounded-md border bg-transparent px-3 text-sm tabular-nums shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-negative"
          />
        </div>
      </label>

      <div id="your-number-hint" className="min-h-8 text-sm" aria-live="polite">
        {parsed.state === "empty" && (
          <p className="text-xs text-muted-foreground">
            Enter a balance to see a year of forgone yield.
          </p>
        )}
        {parsed.state === "invalid" && (
          <p className="text-xs text-muted-foreground">{parsed.hint}</p>
        )}
        {parsed.state === "ok" && lostCents !== null && (
          <p data-testid="your-number-result">
            forgoes{" "}
            <strong className="text-base font-semibold tabular-nums">
              <MoneyText cents={lostCents} />
            </strong>{" "}
            <span className="text-muted-foreground">
              a year at {bill.beyPct}% (13-week T-bills
              {stale && `, out of date: ${formatAsOf(bill.asOf)} auction`}) vs {CHECKING_APY_PCT}%
              checking
            </span>
          </p>
        )}
      </div>

      <div>
        <Button
          variant="outline"
          size="sm"
          onClick={copyLink}
          disabled={parsed.state !== "ok"}
          data-testid="your-number-copy"
        >
          {copied ? (
            <>
              <CheckIcon aria-hidden className="size-3.5" /> Copied
            </>
          ) : (
            <>
              <LinkIcon aria-hidden className="size-3.5" /> Copy link to your number
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
