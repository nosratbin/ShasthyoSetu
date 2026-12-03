import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { addHealthLog, myHealthLogs } from "@/server/tracker";
import { HEALTH_KINDS, HealthEntry } from "@/server/tracker-rules";

const Query = z.object({ kind: z.enum(HEALTH_KINDS).optional(), days: z.coerce.number().int().min(1).max(365).default(90) });

// Mood, symptoms and readings (BP, glucose in mmol/L, weight). POST returns emergency: true for emergency phrases.
export const GET = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return Response.json({ error: "Invalid kind or days" }, { status: 400 });
  return Response.json(await myHealthLogs(user.id, q.data.days, q.data.kind), { headers: { "Cache-Control": "no-store" } });
});

export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = HealthEntry.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await addHealthLog(user.id, user.id, body.data.kind, body.data.value), { status: 201 });
});
