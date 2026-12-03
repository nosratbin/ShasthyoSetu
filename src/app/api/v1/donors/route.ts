import { z } from "zod";
import { handle } from "@/lib/auth/guard";
import { BLOOD_GROUPS, listDonors } from "@/server/directory";
import { parseQuery } from "@/server/params";

const Query = z.object({ bloodGroup: z.enum(BLOOD_GROUPS).optional() });

// Public: blood group, general area and availability only. Contact goes through the Phase 7 consent flow.
export const GET = handle(async (req: Request) => Response.json({ donors: await listDonors(parseQuery(req, Query)) }));
