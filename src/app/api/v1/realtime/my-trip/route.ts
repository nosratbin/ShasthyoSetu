import { z } from "zod";
import { handle, requireRole, HttpError } from "@/lib/auth/guard";
import { myTripQuery, realtime } from "@/lib/realtime";

const Body = z.object({ userId: z.string().min(1) });

// Renews the patient's live trip status. The patient comes from the session; a page loaded for another user gets 401.
export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || body.data.userId !== user.id) throw new HttpError(401, "Signed out");
  return Response.json(await realtime.seal({ query: myTripQuery(user.id) }), { headers: { "Cache-Control": "no-store" } });
});
