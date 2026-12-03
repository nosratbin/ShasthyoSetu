import { handle, requireRole } from "@/lib/auth/guard";
import { myOrgs } from "@/server/consent";

export const GET = handle(async () => Response.json({ orgs: await myOrgs(await requireRole()) }));
