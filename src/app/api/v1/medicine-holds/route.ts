import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myHolds, reserve } from "@/server/medicine";
import { HOLD_MAX_QTY } from "@/server/network-rules";
import { parseBody } from "@/server/params";

const Body = z.object({ inventoryId: z.uuid(), qty: z.number().int().min(1).max(HOLD_MAX_QTY) });

export const GET = handle(async () => {
  const user = await requireRole("patient");
  return Response.json({ holds: await myHolds(user.id) });
});

// Holds units for 2 hours at a pharmacy that is open now. 409 with the reason when it cannot.
export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const b = await parseBody(req, Body);
  return Response.json(await reserve(user.id, b.inventoryId, b.qty), { status: 201 });
});
