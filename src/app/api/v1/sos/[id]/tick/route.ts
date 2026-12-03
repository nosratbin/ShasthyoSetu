import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { advanceTrip } from "@/server/ambulance";

// Advances the simulated trip to now (no body: the server computes it). Called by the open SOS page every few seconds.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/sos/[id]/tick">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await advanceTrip(user.id, id));
});
