import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { createBloodRequest, myBloodRequests } from "@/server/blood";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { parseBody } from "@/server/params";

const Body = z.object({
  hospitalId: z.uuid(),
  bloodGroup: z.enum(BLOOD_GROUPS),
  units: z.number().int().min(1).max(10),
  urgency: z.enum(["normal", "urgent", "critical"]),
  neededBy: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
  orgId: z.uuid().optional(),
});

export const GET = handle(async () => {
  const user = await requireRole();
  return Response.json({ requests: await myBloodRequests(user.id) });
});

// Any signed-in user may ask for blood at a listed hospital; staff may post for their own hospital (orgId).
export const POST = handle(async (req: Request) => {
  const user = await requireRole();
  return Response.json(await createBloodRequest(user.id, await parseBody(req, Body)), { status: 201 });
});
