/**
 * Maps Clerk's hosted UI onto Idle's design tokens so the sign-in/up screens
 * and the user button read as part of the same product, not a bolted-on
 * third party. Clerk 7 renders in-DOM (no iframe), so referencing our CSS
 * custom properties resolves against the same `:root`/`.dark` scope every
 * other surface uses — which means these follow the theme toggle for free.
 */

// Not annotated with Clerk's `Appearance` type on purpose: `@clerk/types` is
// deprecated in Core 3 and not installed, and the type is bundled out of easy
// reach. The `<ClerkProvider appearance={…}>` call site validates this shape.
export const clerkAppearance = {
  variables: {
    colorPrimary: "var(--primary)",
    colorBackground: "var(--card)",
    colorText: "var(--foreground)",
    colorTextSecondary: "var(--muted-foreground)",
    colorInputBackground: "var(--background)",
    colorInputText: "var(--foreground)",
    colorDanger: "var(--destructive)",
    colorNeutral: "var(--foreground)",
    borderRadius: "var(--radius)",
    fontFamily: "var(--font-geist-sans)",
  },
  elements: {
    // The card sits inside our own branded frame, so drop Clerk's outer
    // chrome and let the page provide the surround.
    rootBox: "w-full",
    cardBox: "w-full shadow-none border border-border",
    card: "bg-card",
    headerTitle: "text-foreground",
    headerSubtitle: "text-muted-foreground",
    footer: "bg-transparent",
  },
};
