import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * Content Security Policy (ADR-14). Deliberately the static, config-level
 * variant rather than per-request nonces: nonces force every page dynamic
 * (the CSP guide in node_modules/next/dist/docs is explicit that they are
 * incompatible with static rendering and PPR), and the landing page and
 * Meridian demo staying statically served is a locked performance decision.
 * The cost is `'unsafe-inline'` in script-src — mitigated by the rest of the
 * policy (no foreign script hosts beyond the three vendors below, no
 * objects, no framing) rather than pretended away.
 *
 * Allowed hosts, and why:
 * - Clerk (`*.clerk.accounts.dev`, `*.clerk.com`): clerk-js and its API on
 *   both dev and production instances; `img.clerk.com` serves avatars;
 *   `clerk-telemetry.com` is clerk-js's beacon; Cloudflare Turnstile is
 *   Clerk's bot check on its forms.
 * - Plaid (`cdn.plaid.com`): the Link script and the iframe it opens.
 * - Vercel (`va.vercel-scripts.com`): analytics/speed-insights in dev only —
 *   deployed, both load same-origin under `/_vercel/`.
 * - `ws:` and `'unsafe-eval'` in dev only: HMR and React's dev-mode error
 *   tooling.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com https://cdn.plaid.com${
    isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""
  }`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data: https://img.clerk.com",
  "font-src 'self'",
  `connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://clerk-telemetry.com https://cdn.plaid.com${
    isDev ? " https://va.vercel-scripts.com ws:" : ""
  }`,
  "worker-src 'self' blob:",
  "frame-src https://challenges.cloudflare.com https://cdn.plaid.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  // Nothing on this site may be framed (also expressed as frame-ancestors,
  // for browsers that predate CSP2).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // A treasury dashboard needs none of the powerful browser APIs.
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // Two years, as the preload list requires. Vercel sets HSTS on
  // *.vercel.app; this keeps the guarantee when a custom domain lands.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  // Cache Components: caching is opted into per function/component with
  // "use cache" + cacheLife (lib/rates relies on this for its 6h SWR cache).
  cacheComponents: true,
  poweredByHeader: false,
  // Idle is fictional and takes no new accounts (ADR-15). The old waitlist and
  // sign-up pages lead to the public demo, along with Clerk's nested steps.
  async redirects() {
    return ["/waitlist", "/sign-up"].map((path) => ({
      source: `${path}/:step*`,
      destination: "/dashboard",
      permanent: false,
    }));
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
