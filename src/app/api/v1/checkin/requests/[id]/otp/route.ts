import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { approveWithOtp } from "@/server/consent";

const Body = z.object({ otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

// Patient without the app reads the code from their SMS; staff enter it here.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/checkin/requests/[id]/otp">) => {
  const actor = await requireRole();
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success || !z.uuid().safeParse(id).success) return Response.json({ error: "Enter the 6-digit code" }, { status: 400 });
  return Response.json({ status: "approved", grant: await approveWithOtp(actor, id, body.data.otp) });
});
