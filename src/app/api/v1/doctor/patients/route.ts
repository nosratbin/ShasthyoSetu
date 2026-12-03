import { handle, requireRole } from "@/lib/auth/guard";
import { myPatients } from "@/server/consent";

// Patients who currently allow this doctor access.
export const GET = handle(async () => Response.json({ patients: await myPatients((await requireRole("doctor")).id) }));
