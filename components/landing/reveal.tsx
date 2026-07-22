"use client";

/**
 * Scroll-reveal wrapper. Server-rendered children are visible from the first
 * paint (no-JS and reduced-motion readers see the full page, nothing hidden);
 * only after mount, and only when motion is welcome, does this arm the
 * hidden→shown transition and release each section as it scrolls into view.
 *
 * It drives the DOM node directly through a ref rather than React state — the
 * motion lives in globals.css keyed on the `data-reveal` attribute, inside
 * `prefers-reduced-motion: no-preference`, so the same markup is inert for a
 * reader who asked for stillness.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Reveal({
  children,
  className,
  delayMs = 0,
}: {
  children: ReactNode;
  className?: string;
  /** Stagger sibling reveals by a small per-item delay. */
  delayMs?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (node === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Hide only now that JS is running, so no-JS readers keep the content.
    node.dataset.reveal = "armed";
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            node.dataset.reveal = "in";
            observer.disconnect();
          }
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={cn("reveal", className)}
    >
      {children}
    </div>
  );
}
