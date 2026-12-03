import { handle, requireRole } from "@/lib/auth/guard";
import { myAccessLog } from "@/server/consent";

// Who looked at what, when.
export const GET = handle(async () => Response.json({ log: await myAccessLog((await requireRole("patient")).id) }));
