import { handle, HttpError } from "@/lib/auth/guard";
import { doctorProfile } from "@/server/booking";

// Public doctor profile with bookable sessions for the next 30 days.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/v1/doctors/[id]">) => {
  const { id } = await ctx.params;
  const d = await doctorProfile(id.slice(0, 100));
  if (!d) throw new HttpError(404, "Doctor not found");
  return Response.json(d);
});
