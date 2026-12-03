import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { book, myAppointments } from "@/server/booking";

const Body = z.object({ sessionId: z.uuid(), reason: z.string().trim().max(300).optional() });

export const GET = handle(async () => Response.json({ appointments: await myAppointments((await requireRole("patient")).id) }));

// Books the next serial number in a session (capacity enforced under a row lock).
export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Choose a session" }, { status: 400 });
  return Response.json(await book(user.id, body.data.sessionId, body.data.reason || null), { status: 201 });
});
