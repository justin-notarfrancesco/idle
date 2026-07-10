import { getRatesBundle } from "@/lib/rates";

/**
 * Internal polling endpoint for client components. `getRatesBundle()` is
 * cached (6-hour revalidate, stale-while-revalidate), so this route can be
 * polled freely without ever passing traffic through to FRED or Treasury
 * more often than the revalidation allows.
 */
export async function GET(): Promise<Response> {
  return Response.json(await getRatesBundle());
}
