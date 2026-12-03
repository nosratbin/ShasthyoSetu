import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { requestStatus } from "@/server/consent";

// Polled by the check-in screen while the patient decides.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/v1/checkin/requests/[id]">) => {
  const actor = await requireRole();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await requestStatus(actor, id), { headers: { "Cache-Control": "no-store" } });
});
