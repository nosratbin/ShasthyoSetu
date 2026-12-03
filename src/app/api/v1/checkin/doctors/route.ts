import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { doctorsAt } from "@/server/consent";
import { parseQuery } from "@/server/params";

const Query = z.object({ orgId: z.uuid() });

export const GET = handle(async (req: Request) => {
  const actor = await requireRole();
  return Response.json({ doctors: await doctorsAt(actor, parseQuery(req, Query).orgId) });
});
