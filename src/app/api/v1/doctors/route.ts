import { z } from "zod";
import { handle } from "@/lib/auth/guard";
import { listDoctors } from "@/server/booking";
import { parseQuery, q } from "@/server/params";

const Query = z.object({ specialty: q.text, orgId: z.uuid().optional() });

// Public doctor directory.
export const GET = handle(async (req: Request) => Response.json({ doctors: await listDoctors(parseQuery(req, Query)) }));
