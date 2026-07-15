/**
 * The empty state a real user meets in every workspace section today: an
 * icon, an honest line about what will live here, and — where it helps — a
 * door back to the demo. No fabricated balances or positions; the workspace
 * starts genuinely empty and fills once account connection ships.
 */

import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

export function WorkspaceEmpty({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center",
        className,
      )}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-base font-medium">{title}</h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground text-pretty">
          {description}
        </p>
      </div>
      {action}
    </div>
  );
}
