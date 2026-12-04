import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { setStock } from "@/server/medicine";
import { parseBody, uuidParam } from "@/server/params";

const Body = z.object({ onHand: z.number().int().min(0).max(100_000), priceBdt: z.number().min(0).max(1_000_000).optional() });

// Reports a new shelf count. 409 if it would be below units customers are holding.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/v1/pharmacy/stock/[id]">) => {
  const user = await requireRole("pharmacy");
  const id = await uuidParam(ctx);
  const b = await parseBody(req, Body);
  await setStock(user.id, id, b.onHand, b.priceBdt);
  return Response.json({ ok: true });
});
