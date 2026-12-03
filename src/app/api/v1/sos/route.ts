import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { requestAmbulance } from "@/server/ambulance";

// Pickup must be inside Bangladesh (rough bounding box): rejects typing mistakes and 0,0 from failed GPS.
const Body = z.object({
  lat: z.number().min(20.5).max(26.7),
  lng: z.number().min(88).max(92.7),
  needIcu: z.boolean().default(false),
});

// SOS: assigns a demo ambulance. 201 new trip, 200 the trip already running, 409 none free (call 999).
export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Pickup location must be in Bangladesh" }, { status: 400 });
  const r = await requestAmbulance(user.id, { lat: body.data.lat, lng: body.data.lng }, body.data.needIcu);
  if (!r) return Response.json({ error: "No ambulance is free right now. Call 999 or 16263." }, { status: 409 });
  return Response.json(r, { status: r.existing ? 200 : 201 });
});
