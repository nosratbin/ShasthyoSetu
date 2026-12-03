import { handle, requireRole } from "@/lib/auth/guard";
import { myPendingRequests } from "@/server/consent";

export const GET = handle(async () => Response.json({ requests: await myPendingRequests((await requireRole("patient")).id) }));
