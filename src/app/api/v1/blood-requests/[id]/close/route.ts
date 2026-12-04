import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { closeBloodRequest } from "@/server/blood";
import { parseBody, uuidParam } from "@/server/params";

const Body = z.object({ status: z.enum(["fulfilled", "cancelled"]) });

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/blood-requests/[id]/close">) => {
  const user = await requireRole();
  const id = await uuidParam(ctx);
  await closeBloodRequest(user.id, id, (await parseBody(req, Body)).status);
  return Response.json({ ok: true });
});
