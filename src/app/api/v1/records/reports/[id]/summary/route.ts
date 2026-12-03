import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { summarizeReport } from "@/server/records";

const Body = z.object({ lang: z.enum(["bn", "en"]) });

// Patient asks for a plain-language summary of their own report (sample reports only on the free Gemini tier).
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/records/reports/[id]/summary">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !body.success) return Response.json({ error: "Send lang: bn or en" }, { status: 400 });
  return Response.json(await summarizeReport(user.id, id, body.data.lang));
});
