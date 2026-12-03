import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp } from "@/server/consent";
import { createRecord, grantRecords } from "@/server/records";

const text = (max: number) => z.string().trim().max(max).optional();
const Body = z.object({
  notes: text(4000), diagnosisText: text(500), advice: text(2000),
  items: z.array(z.object({
    medicineName: z.string().trim().min(1).max(120), dose: z.string().trim().min(1).max(60),
    frequency: z.string().trim().min(1).max(60), days: z.number().int().min(1).max(365),
  })).max(30),
}).refine((b) => b.notes || b.diagnosisText || b.advice || b.items.length, "Write a note or add a medicine");

// Past records (needs the "prescriptions" scope) and a new visit record + prescription (needs any active grant).
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/v1/doctor/patients/[grantId]/records">) => {
  const actor = await requireRole("doctor");
  const { grantId } = await ctx.params;
  if (!z.uuid().safeParse(grantId).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  return Response.json(await grantRecords(actor, grantId, clientIp(req.headers)), { headers: { "Cache-Control": "no-store" } });
});

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/doctor/patients/[grantId]/records">) => {
  const actor = await requireRole("doctor");
  const { grantId } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(grantId).success) return Response.json({ error: "Invalid id" }, { status: 400 });
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await createRecord(actor, grantId, body.data, clientIp(req.headers)), { status: 201 });
});
