import { handle, requireRole } from "@/lib/auth/guard";

export const GET = handle(async () => Response.json(await requireRole()));
