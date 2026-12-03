import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { createSession, mySessions } from "@/server/booking";
import { dhakaInstant } from "@/server/booking-rules";

const Body = z.object({
  affiliationId: z.uuid(),
  date: z.iso.date(),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
  capacity: z.coerce.number().int(),
  mode: z.enum(["in_person", "tele"]).default("in_person"),
});

export const GET = handle(async () => Response.json({ sessions: await mySessions((await requireRole("doctor")).id) }));

// Doctor adds a chamber session; times are Dhaka local.
export const POST = handle(async (req: Request) => {
  const actor = await requireRole("doctor");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Fill in hospital, date, times and patients" }, { status: 400 });
  const { date, start, end, ...rest } = body.data;
  return Response.json(await createSession(actor, { ...rest, startsAt: dhakaInstant(date, start), endsAt: dhakaInstant(date, end) }), { status: 201 });
});
