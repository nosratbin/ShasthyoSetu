import { handle, requireRole } from "@/lib/auth/guard";
import { collectHold } from "@/server/medicine";
import { uuidParam } from "@/server/params";

// Customer picked up: ends the hold and lowers stock by the same units.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/pharmacy/holds/[id]/collect">) => {
  const user = await requireRole("pharmacy");
  await collectHold(user.id, await uuidParam(ctx));
  return Response.json({ ok: true });
});
