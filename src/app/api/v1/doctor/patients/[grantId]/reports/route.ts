import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp } from "@/server/consent";
import { grantReports } from "@/server/records";

// Patient's reports through a grant with the "reports" scope; logged.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/v1/doctor/patients/[grantId]/reports">) => {
  const actor = await requireRole("doctor");
  const { grantId } = await ctx.params;
  if (!z.uuid().safeParse(grantId).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await grantReports(actor, grantId, clientIp(req.headers)), { headers: { "Cache-Control": "no-store" } });
});
