import { AppShell } from "@/components/app-shell";

/** Everything user-facing lives inside the shell; /debug stays bare. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
