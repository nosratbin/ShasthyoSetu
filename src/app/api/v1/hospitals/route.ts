import { z } from "zod";
import { handle } from "@/lib/auth/guard";
import { listHospitals } from "@/server/directory";
import { center, parseQuery, q } from "@/server/params";
import { orgTypeEnum } from "@/db/schema";

const Query = z.object({
  lat: q.lat, lng: q.lng, specialty: q.text, emergency: q.flag, icu: q.flag,
  type: z.enum(orgTypeEnum.enumValues).optional(),
});

// Public: ranked hospitals with reported (not live) capacity.
export const GET = handle(async (req: Request) => {
  const p = parseQuery(req, Query);
  return Response.json({ hospitals: await listHospitals(center(p), p) });
});
