import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp, lookupCard } from "@/server/consent";

const Body = z.object({ orgId: z.uuid(), healthId: z.string().min(12).max(40) });

// Receptionist scan: returns name, Health ID and age only.
export const POST = handle(async (req: Request) => {
  const actor = await requireRole();
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Send orgId and healthId" }, { status: 400 });
  return Response.json(await lookupCard(actor, body.data.orgId, body.data.healthId, clientIp(req.headers)));
});
