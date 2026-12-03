import { handle, requireRole } from "@/lib/auth/guard";
import { referralOrgs } from "@/server/tracker";

// Hospitals and clinics a CHW can refer a patient to.
export const GET = handle(async () => { await requireRole("chw"); return Response.json(await referralOrgs()); });
