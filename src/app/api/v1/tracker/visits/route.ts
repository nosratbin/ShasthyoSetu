import { handle, requireRole } from "@/lib/auth/guard";
import { myVisits } from "@/server/tracker";

// Community health worker visits to the signed-in patient.
export const GET = handle(async () => Response.json(await myVisits((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));
