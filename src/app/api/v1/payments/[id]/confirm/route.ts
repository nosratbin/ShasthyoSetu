import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { confirmPayment } from "@/server/booking";

const Body = z.object({ outcome: z.enum(["success", "fail"]) });

// Simulated gateway result. Real gateways would call a signed webhook instead.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/payments/[id]/confirm">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !z.uuid().safeParse(id).success) return Response.json({ error: "Invalid request" }, { status: 400 });
  return Response.json(await confirmPayment(user.id, id, body.data.outcome));
});
