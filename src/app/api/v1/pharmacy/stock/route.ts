import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myPharmacies, pharmacyHolds, pharmacyStock } from "@/server/medicine";
import { parseQuery } from "@/server/params";

const Query = z.object({ orgId: z.uuid().optional() });

// Pharmacy staff: their pharmacies, plus stock and active holds for one (the first by default).
export const GET = handle(async (req: Request) => {
  const user = await requireRole("pharmacy");
  const shops = await myPharmacies(user.id);
  const orgId = parseQuery(req, Query).orgId ?? shops[0]?.id;
  if (!orgId) return Response.json({ pharmacies: [], stock: [], holds: [] });
  return Response.json({ pharmacies: shops, orgId, stock: await pharmacyStock(user.id, orgId), holds: await pharmacyHolds(user.id, orgId) });
});
