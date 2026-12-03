import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myPregnancy, startPregnancy } from "@/server/tracker";

const Body = z.object({ lmp: z.iso.date() });

// The tracked pregnancy (due date, weeks, antenatal contacts ahead) or null; POST starts tracking from the last period date.
export const GET = handle(async () => Response.json(await myPregnancy((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));

export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Send lmp as YYYY-MM-DD" }, { status: 400 });
  return Response.json(await startPregnancy(user.id, body.data.lmp), { status: 201 });
});
