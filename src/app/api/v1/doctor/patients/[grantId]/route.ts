import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp, readSummary } from "@/server/consent";

// Reads the patient's summary through an active grant; every call is written to the access log.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/v1/doctor/patients/[grantId]">) => {
  const actor = await requireRole("doctor");
  const { grantId } = await ctx.params;
  if (!z.uuid().safeParse(grantId).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await readSummary(actor, grantId, clientIp(req.headers)), { headers: { "Cache-Control": "no-store" } });
});
