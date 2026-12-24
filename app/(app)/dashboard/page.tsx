import type { Metadata } from "next";
import { Dashboard } from "@/components/dashboard";

export const metadata: Metadata = { title: "Dashboard · Idle" };

/**
 * Dashboard route. The rates come from the demo layout's cached bundle, so
 * this renders into the static shell and arrives instantly with the last
 * known rates, which the client then revalidates quietly. The ledger itself
 * is client state.
 */
export default function DashboardPage() {
  return <Dashboard />;
}
