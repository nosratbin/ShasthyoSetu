import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { approveAsPatient, denyAsPatient } from "@/server/consent";

const Body = z.object({ action: z.enum(["approve", "deny"]) });

// Patient answers an access request in the app.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/card/requests/[id]">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !z.uuid().safeParse(id).success) return Response.json({ error: "Invalid request" }, { status: 400 });
  if (body.data.action === "deny") { await denyAsPatient(user.id, id); return Response.json({ status: "denied" }); }
  return Response.json({ status: "approved", grant: await approveAsPatient(user.id, id) });
});
