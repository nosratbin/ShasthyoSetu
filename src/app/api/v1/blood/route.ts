import { handle } from "@/lib/auth/guard";
import { bloodAvailability, listDrives } from "@/server/blood";

// Public: units per group at each blood bank (as last reported) and upcoming donation drives.
export const GET = handle(async () => Response.json({ banks: await bloodAvailability(), drives: await listDrives() }));
