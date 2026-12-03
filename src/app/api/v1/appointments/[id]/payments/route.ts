import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { startPayment } from "@/server/booking";
import { METHODS } from "@/server/booking-rules";

const Body = z.object({ method: z.enum(METHODS) });

// Starts a simulated payment. Online methods continue at /pay/<id>; cash stays pending until paid at the counter.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/appointments/[id]/payments">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !z.uuid().safeParse(id).success) return Response.json({ error: "Choose a payment method" }, { status: 400 });
  const p = await startPayment(user.id, id, body.data.method);
  return Response.json({ ...p, checkoutUrl: p.method === "cash" ? null : `/pay/${p.id}` }, { status: 201 });
});
