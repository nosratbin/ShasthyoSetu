import { handle, requireRole } from "@/lib/auth/guard";
import { endPregnancy } from "@/server/tracker";

// Stops tracking the current pregnancy.
export const POST = handle(async () => Response.json(await endPregnancy((await requireRole("patient")).id)));
