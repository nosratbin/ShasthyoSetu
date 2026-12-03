import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { cancelTrip } from "@/server/ambulance";

// Cancels a trip until the crew arrives; the ambulance becomes available again.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/sos/[id]/cancel">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await cancelTrip(user.id, id));
});
