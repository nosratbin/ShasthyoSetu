import { ambulanceFleetQuery, realtime } from "@/lib/realtime";

// Re-seals the public fleet query so open maps keep receiving positions after the ~60 s capability expires.
export async function POST() {
  const sealed = await realtime.seal({ query: ambulanceFleetQuery() });
  return Response.json(sealed, { headers: { "Cache-Control": "no-store" } });
}
