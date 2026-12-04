import { handle, requireRole } from "@/lib/auth/guard";
import { requestContacts } from "@/server/blood";
import { uuidParam } from "@/server/params";

// Phones of donors who said yes and consented, only while the request is open, only to its owner.
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/v1/blood-requests/[id]/contacts">) => {
  const user = await requireRole();
  return Response.json({ donors: await requestContacts(user.id, await uuidParam(ctx)) });
});
