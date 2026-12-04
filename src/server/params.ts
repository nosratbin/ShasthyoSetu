import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";

// Query-string helpers for public GET endpoints.
const flag = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1").optional();
export const q = {
  flag,
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  text: z.string().trim().min(1).max(80).optional(),
};

/** Parses URL search params with a zod object; invalid input becomes a 400. */
export function parseQuery<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  const r = schema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}

export const center = (p: { lat?: number; lng?: number }) => (p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : undefined);

/** Parses a JSON body with a zod object; invalid input becomes a 400 with a readable message. */
export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const r = schema.safeParse(await req.json().catch(() => null));
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => i.message).join("; "));
  return r.data;
}

/** Route id params are uuids; anything else is a 400 before it reaches the database. */
export async function uuidParam(ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) throw new HttpError(400, "Invalid id");
  return id;
}
