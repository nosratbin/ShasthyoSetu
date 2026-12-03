import { handle } from "@/lib/auth/guard";
import { listAmbulances } from "@/server/directory";

// Public: fleet positions and status only (no driver details).
export const GET = handle(async () => Response.json({ ambulances: await listAmbulances() }));
