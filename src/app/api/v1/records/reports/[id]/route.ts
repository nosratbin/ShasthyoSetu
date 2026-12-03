import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { ownReport, ownReportUrl } from "@/server/records";

// One of the patient's reports with its AI summaries and a 5-minute download link (the storage key is never sent).
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/v1/records/reports/[id]">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  const { report: r, summaries } = await ownReport(user.id, id);
  const report = { id: r.id, title: r.title, kind: r.kind, mime: r.mime, sizeBytes: r.sizeBytes, createdAt: r.createdAt, isDemo: r.isDemo };
  return Response.json({ report, summaries, url: await ownReportUrl(user.id, id) }, { headers: { "Cache-Control": "no-store" } });
});
