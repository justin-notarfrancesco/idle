import { LogoMark } from "@/components/logo";

/**
 * The neutral shell shown while the authenticated workspace resolves. Under
 * Cache Components the auth check (`auth.protect()`, which reads cookies) is a
 * dynamic hole deferred to request time; this is the static fallback that
 * streams first. Signed-out visitors are redirected before they ever see the
 * workspace, so in practice only a signed-in user glimpses this, briefly.
 */
export function WorkspaceBoot() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-6">
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <LogoMark className="h-5 text-foreground" />
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          idle
        </span>
        <span
          aria-hidden
          className="size-1.5 animate-pulse rounded-full bg-chart-1"
        />
        Loading your workspace…
      </span>
    </div>
  );
}
