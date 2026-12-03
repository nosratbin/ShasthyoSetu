import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { addMedication, medicineOverview } from "@/server/tracker";
import { Times } from "@/server/tracker-rules";

const Body = z.object({
  name: z.string().trim().min(1).max(120), dose: z.string().trim().min(1).max(60), times: Times,
  startDate: z.iso.date().optional(), endDate: z.iso.date().nullable().optional(),
});

// The patient's medicines, today's doses and adherence (7 and 30 days); POST adds a medicine.
export const GET = handle(async () => Response.json(await medicineOverview((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));

export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await addMedication(user.id, body.data), { status: 201 });
});
