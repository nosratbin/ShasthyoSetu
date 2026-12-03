import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { markVaccine, unmarkVaccine } from "@/server/tracker";
import { EPI_CODES } from "@/server/tracker-rules";

const Body = z.object({ code: z.enum(EPI_CODES), givenOn: z.iso.date() });

// Marks a vaccine given (POST) or removes a mistaken entry (DELETE ?code=).
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/v1/tracker/children/[id]/vaccines">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!z.uuid().safeParse(id).success || !body.success) return Response.json({ error: "Send code and givenOn" }, { status: 400 });
  return Response.json(await markVaccine(user.id, id, body.data.code, body.data.givenOn));
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/v1/tracker/children/[id]/vaccines">) => {
  const user = await requireRole("patient");
  const { id } = await ctx.params;
  const code = z.enum(EPI_CODES).safeParse(new URL(req.url).searchParams.get("code"));
  if (!z.uuid().safeParse(id).success || !code.success) return Response.json({ error: "Send ?code=" }, { status: 400 });
  return Response.json(await unmarkVaccine(user.id, id, code.data));
});
