import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { createRequest } from "@/server/consent";
import { MAX_DURATION_HOURS, SCOPES } from "@/server/consent-rules";

const Body = z.object({
  orgId: z.uuid(), cardId: z.uuid(), doctorId: z.string().min(1).max(100),
  scopes: z.array(z.enum(SCOPES)).min(1).default(["summary"]),
  durationHours: z.number().int().min(1).max(MAX_DURATION_HOURS).optional(),
});

// Asks the patient to let a named doctor at this hospital see their records for a limited time.
export const POST = handle(async (req: Request) => {
  const actor = await requireRole();
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0].message }, { status: 400 });
  return Response.json(await createRequest(actor, body.data), { status: 201 });
});
