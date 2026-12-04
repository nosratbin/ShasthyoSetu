import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { createDrive, listDrives } from "@/server/blood";
import { parseBody } from "@/server/params";

const Body = z.object({
  orgId: z.uuid(),
  title: z.string().trim().min(3).max(100),
  startsAt: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
  address: z.string().trim().min(3).max(200),
});

export const GET = handle(async () => Response.json({ drives: await listDrives() }));

// Blood bank or hospital staff announce a drive for their own organisation, future dates only.
export const POST = handle(async (req: Request) => {
  const user = await requireRole("blood_bank", "hospital_admin", "hospital_staff");
  return Response.json(await createDrive(user.id, await parseBody(req, Body)), { status: 201 });
});
