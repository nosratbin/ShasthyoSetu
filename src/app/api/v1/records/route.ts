import { handle, requireRole } from "@/lib/auth/guard";
import { myRecords } from "@/server/records";

// The patient's own visit notes and prescriptions.
export const GET = handle(async () => Response.json(await myRecords((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));
