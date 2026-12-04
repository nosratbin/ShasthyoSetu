import { z } from "zod";
import { handle } from "@/lib/auth/guard";
import { searchMedicine } from "@/server/medicine";
import { center, parseQuery, q } from "@/server/params";

const Query = z.object({ q: z.string().trim().min(2, "Type at least 2 letters").max(60), lat: q.lat, lng: q.lng });

// Public: pharmacies stocking a generic, with reported units free (on hand minus live holds), nearest first.
export const GET = handle(async (req: Request) => {
  const p = parseQuery(req, Query);
  return Response.json({ results: await searchMedicine(p.q, center(p)) });
});
