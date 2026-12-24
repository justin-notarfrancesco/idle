import { getCurrentRatesBundle } from "@/lib/rates";

/**
 * Internal polling endpoint for client components, and how a statically
 * served page finds out that its own rates are old. It must therefore never
 * be prerendered: it once was, and Vercel served the build's copy 11 weeks
 * later. `s-maxage` has no stale-while-revalidate, so the CDN absorbs traffic
 * for 15 minutes and then has to ask again; behind it, upstream calls are
 * still limited by the 6-hour cache in `lib/rates`.
 */
export async function GET(): Promise<Response> {
  return Response.json(await getCurrentRatesBundle(), {
    headers: { "Cache-Control": "public, max-age=0, s-maxage=900" },
  });
}
