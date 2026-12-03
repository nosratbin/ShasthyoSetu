import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { todaysQueue } from "@/server/booking";
import { parseQuery } from "@/server/params";

const Query = z.object({ orgId: z.uuid() });

// Today's booked patients at this hospital, in serial order.
export const GET = handle(async (req: Request) => {
  const actor = await requireRole();
  return Response.json({ queue: await todaysQueue(actor, parseQuery(req, Query).orgId) }, { headers: { "Cache-Control": "no-store" } });
});
