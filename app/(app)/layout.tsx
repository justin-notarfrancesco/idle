import { AppShell } from "@/components/app-shell";
import { SnapshotBanner } from "@/components/snapshot-banner";
import { getRatesBundle } from "@/lib/rates";

/** Everything user-facing lives inside the shell; /debug stays bare. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Served from the same 6-hour cache every page already hits — the banner
  // costs no extra upstream call and revalidates client-side on its own.
  const rates = await getRatesBundle();
  return (
    <AppShell
      rates={{
        auctions: rates.auctions,
        moneyMarketRatePct: rates.policy.sofr.value,
      }}
      banner={
        <SnapshotBanner
          initial={{ fetchedAt: rates.fetchedAt, source: rates.source }}
        />
      }
    >
      {children}
    </AppShell>
  );
}
