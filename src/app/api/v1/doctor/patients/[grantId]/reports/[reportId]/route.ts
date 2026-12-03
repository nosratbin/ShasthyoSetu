import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp } from "@/server/consent";
import { grantReportUrl } from "@/server/records";

// A 5-minute download link for one report; logged.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/v1/doctor/patients/[grantId]/reports/[reportId]">) => {
  const actor = await requireRole("doctor");
  const { grantId, reportId } = await ctx.params;
  if (!z.uuid().safeParse(grantId).success || !z.uuid().safeParse(reportId).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json({ url: await grantReportUrl(actor, grantId, reportId, clientIp(req.headers)) }, { headers: { "Cache-Control": "no-store" } });
});
