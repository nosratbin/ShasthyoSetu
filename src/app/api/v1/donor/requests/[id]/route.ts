import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { respond } from "@/server/blood";
import { parseBody, uuidParam } from "@/server/params";

const Body = z.object({ response: z.enum(["willing", "declined"]) });

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/donor/requests/[id]">) => {
  const user = await requireRole("donor");
  const id = await uuidParam(ctx);
  await respond(user.id, id, (await parseBody(req, Body)).response);
  return Response.json({ ok: true });
});
