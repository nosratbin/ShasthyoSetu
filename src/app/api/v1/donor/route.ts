import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { myDonor, saveDonor } from "@/server/blood";
import { BLOOD_GROUPS } from "@/server/network-rules";
import { parseBody } from "@/server/params";

const Body = z.object({
  bloodGroup: z.enum(BLOOD_GROUPS),
  area: z.string().trim().min(2, "Enter your area").max(60),
  lat: z.number().min(20.5).max(26.7, "Location must be in Bangladesh"),
  lng: z.number().min(88).max(92.7, "Location must be in Bangladesh"),
  phone: z.string().trim().regex(/^\+?880\s?1\d{3}-?\d{6}$|^01\d{9}$/, "Enter a Bangladeshi mobile number"),
  lastDonationAt: z.iso.date().nullable(),
  available: z.boolean(),
  contactConsent: z.boolean(),
});

export const GET = handle(async () => {
  const user = await requireRole();
  return Response.json({ donor: await myDonor(user.id) });
});

// Sign up or update as a donor. Any signed-in user; adds only the donor role.
export const PUT = handle(async (req: Request) => {
  const user = await requireRole();
  const b = await parseBody(req, Body);
  if (b.lastDonationAt && b.lastDonationAt > new Date().toISOString().slice(0, 10)) {
    return Response.json({ error: "Last donation date cannot be in the future" }, { status: 400 });
  }
  await saveDonor(user.id, b);
  return Response.json({ ok: true });
});
