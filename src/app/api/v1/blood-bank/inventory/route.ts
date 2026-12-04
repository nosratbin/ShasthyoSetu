import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myBanks, setBloodUnits } from "@/server/blood";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { parseBody } from "@/server/params";

const Body = z.object({ bankId: z.uuid(), bloodGroup: z.enum(BLOOD_GROUPS), units: z.number().int().min(0).max(10_000) });

export const GET = handle(async () => {
  const user = await requireRole("blood_bank");
  return Response.json({ banks: await myBanks(user.id) });
});

export const PUT = handle(async (req: Request) => {
  const user = await requireRole("blood_bank");
  const b = await parseBody(req, Body);
  await setBloodUnits(user.id, b.bankId, b.bloodGroup, b.units);
  return Response.json({ ok: true });
});
