import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myAppointment } from "@/server/booking";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/v1/appointments/[id]">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await myAppointment(user.id, id));
});
