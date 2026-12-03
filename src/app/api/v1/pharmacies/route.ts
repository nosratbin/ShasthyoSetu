import { z } from "zod";
import { handle } from "@/lib/auth/guard";
import { listPharmacies } from "@/server/directory";
import { center, parseQuery, q } from "@/server/params";

const Query = z.object({ lat: q.lat, lng: q.lng, category: q.text, openNow: q.flag });

// Public: pharmacies by distance; open/closed computed in Asia/Dhaka time.
export const GET = handle(async (req: Request) => {
  const p = parseQuery(req, Query);
  return Response.json({ pharmacies: await listPharmacies(center(p), p) });
});
