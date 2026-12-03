import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { stopMedication } from "@/server/tracker";

// Ends a medicine today; its history stays.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/tracker/medications/[id]/stop">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await stopMedication(user.id, id));
});
