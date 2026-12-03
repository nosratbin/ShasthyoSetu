import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { revokeGrant } from "@/server/consent";

// Patient ends a doctor's access early.
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/v1/card/grants/[id]">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  await revokeGrant(user.id, id);
  return Response.json({ revoked: true });
});
