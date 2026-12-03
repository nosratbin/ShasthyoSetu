import { handle, requireRole } from "@/lib/auth/guard";
import { rotateEmergencyToken } from "@/server/consent";

// Rotating the token makes any printed emergency QR stop working.
export const POST = handle(async () => Response.json({ emergencyToken: await rotateEmergencyToken((await requireRole("patient")).id) }));
