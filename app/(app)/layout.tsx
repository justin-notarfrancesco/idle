import { AppShell } from "@/components/app-shell";
import { RatesProvider } from "@/components/rates-provider";
import { SnapshotBanner } from "@/components/snapshot-banner";
import { getRatesBundle } from "@/lib/rates";

/**
 * Everything user-facing lives inside the shell; /debug stays bare. The
 * layout owns the demo's one rates bundle: the pages below read it from
 * `RatesProvider`, which corrects it client-side when the static page is old.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <RatesProvider initial={await getRatesBundle()}>
      <AppShell banner={<SnapshotBanner />}>{children}</AppShell>
    </RatesProvider>
  );
}
