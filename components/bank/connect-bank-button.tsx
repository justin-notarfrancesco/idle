"use client";

/**
 * The Plaid Link launcher. One button, two modes: fresh connect (exchange a
 * public token, record the item) and update mode (repair a `login_required`
 * connection — Link heals the existing token, no exchange).
 *
 * The flow is deliberately server-anchored: the click asks a server action
 * for a link token (where role and plan are enforced), Link runs in Plaid's
 * iframe against that token, and the resulting public token goes straight
 * back into a server action. No Plaid secret, access token, or bank
 * credential ever exists in this bundle.
 */

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { usePlaidLink } from "react-plaid-link";
import { Button } from "@/components/ui/button";
import {
  createBankLinkTokenAction,
  exchangeBankPublicTokenAction,
  repairBankItemAction,
} from "@/lib/bank/actions";

export function ConnectBankButton({
  orgId,
  itemId,
  children,
  variant = "default",
  size = "sm",
}: {
  orgId: string;
  /** Present = update mode, repairing this connection. */
  itemId?: string;
  children: React.ReactNode;
  variant?: "default" | "outline";
  size?: "sm" | "default";
}) {
  const router = useRouter();
  const [linkToken, setLinkToken] = useState<string | null>(null);
  // Intent to open Link once the script and token are both ready. A ref,
  // not state: it never drives a render — the effect below is the only
  // reader, and `linkToken` already re-enables the button on exit.
  const wantOpen = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const onSuccess = useCallback(
    (publicToken: string, metadata: {
      institution: { institution_id: string; name: string } | null;
    }) => {
      setLinkToken(null);
      startTransition(async () => {
        const result =
          itemId !== undefined
            ? await repairBankItemAction(orgId, itemId)
            : await exchangeBankPublicTokenAction({
                orgId,
                publicToken,
                institutionId: metadata.institution?.institution_id ?? null,
                institutionName: metadata.institution?.name ?? null,
              });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.refresh();
      });
    },
    [orgId, itemId, router],
  );

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess,
    onExit: () => {
      wantOpen.current = false;
      setLinkToken(null);
    },
  });

  // The token arrives async, so the click just records intent; Link (an
  // external system) opens the moment the script and token are both ready.
  useEffect(() => {
    if (wantOpen.current && ready && linkToken !== null) {
      wantOpen.current = false;
      open();
    }
  }, [ready, linkToken, open]);

  function begin() {
    setError(null);
    startTransition(async () => {
      const result = await createBankLinkTokenAction(orgId, itemId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      wantOpen.current = true;
      setLinkToken(result.value.linkToken);
    });
  }

  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        variant={variant}
        size={size}
        onClick={begin}
        disabled={pending || linkToken !== null}
        data-testid={itemId === undefined ? "connect-bank" : "reconnect-bank"}
      >
        {children}
      </Button>
      {error !== null && <p className="text-[13px] text-negative">{error}</p>}
    </div>
  );
}
