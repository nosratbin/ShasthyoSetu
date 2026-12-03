import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { logDose } from "@/server/tracker";

const Body = z.object({ scheduleId: z.uuid(), scheduledAt: z.iso.datetime({ offset: true }), status: z.enum(["taken", "skipped"]) });

// Marks one dose taken or skipped (sending it again changes the answer; it never adds a second row).
export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Send scheduleId, scheduledAt and status" }, { status: 400 });
  return Response.json(await logDose(user.id, body.data.scheduleId, new Date(body.data.scheduledAt), body.data.status));
});
