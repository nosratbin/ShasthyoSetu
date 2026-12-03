import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp } from "@/server/consent";
import { myRecordedVisits, recordVisit } from "@/server/tracker";

const Body = z.object({
  healthId: z.string().min(12).max(40), notes: z.string().trim().min(1).max(2000), referredOrgId: z.uuid().nullable().optional(),
  bp: z.object({ systolic: z.number().int().min(50).max(300), diastolic: z.number().int().min(20).max(200) })
    .refine((v) => v.systolic > v.diastolic, "The top number must be higher than the bottom number").optional(),
});

// CHW: visits they recorded (GET); record a home visit by Health ID, with an optional BP reading (POST). Logged for the patient.
export const GET = handle(async () => Response.json(await myRecordedVisits(await requireRole("chw")), { headers: { "Cache-Control": "no-store" } }));

export const POST = handle(async (req: Request) => {
  const actor = await requireRole("chw");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await recordVisit(actor, body.data, clientIp(req.headers)), { status: 201 });
});
