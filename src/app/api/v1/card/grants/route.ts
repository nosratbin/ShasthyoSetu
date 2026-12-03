import { handle, requireRole } from "@/lib/auth/guard";
import { myGrants } from "@/server/consent";

export const GET = handle(async () => Response.json({ grants: await myGrants((await requireRole("patient")).id) }));
