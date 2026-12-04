import { handle, requireRole } from "@/lib/auth/guard";
import { cancelHold } from "@/server/medicine";
import { uuidParam } from "@/server/params";

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/v1/medicine-holds/[id]/cancel">) => {
  const user = await requireRole("patient");
  await cancelHold(user.id, await uuidParam(ctx));
  return Response.json({ ok: true });
});
