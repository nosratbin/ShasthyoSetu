import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { cancel } from "@/server/booking";

// Cancel before the session starts; a paid fee is refunded (simulated).
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/appointments/[id]/cancel">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await cancel(user.id, id));
});
