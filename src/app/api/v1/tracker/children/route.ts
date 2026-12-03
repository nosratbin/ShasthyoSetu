import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { addChild, myChildren } from "@/server/tracker";

const Body = z.object({ name: z.string().trim().min(1).max(80), dob: z.iso.date() });

// The patient's children with their vaccine schedule; POST adds a child.
export const GET = handle(async () => Response.json(await myChildren((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));

export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await addChild(user.id, body.data.name, body.data.dob), { status: 201 });
});
