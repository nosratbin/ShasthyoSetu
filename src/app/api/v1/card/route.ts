import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { getMyCard, updateCard } from "@/server/consent";
import { BLOOD_GROUPS } from "@/server/directory";

const list = z.array(z.string().trim().min(1).max(80)).max(20);
const Body = z.object({
  bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
  dob: z.iso.date().nullable(),
  allergies: list, chronicConditions: list, currentMedicines: list,
  emergencyContactName: z.string().trim().max(80).nullable(),
  emergencyContactPhone: z.string().trim().regex(/^\+?[0-9 -]{6,20}$/, "Enter a phone number").nullable(),
}).partial();

// The signed-in patient's own Health Card (created on first call).
export const GET = handle(async () => Response.json(await getMyCard((await requireRole("patient")).id)));

export const PATCH = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await updateCard(user.id, body.data));
});
