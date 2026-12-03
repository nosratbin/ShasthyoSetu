import "server-only";
import { connection } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles, userRoles } from "@/db/schema";
import { auth } from "./server";

export type Role = (typeof userRoles.$inferSelect)["role"];

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Signed-in user with their roles. A first sign-in creates the profile with the default patient role. */
export async function getCurrentUser() {
  await connection(); // per-request data: never prerender
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user) return null;

  await db.insert(profiles).values({ userId: user.id, fullName: user.name || user.email }).onConflictDoNothing();
  await db.insert(userRoles).values({ userId: user.id, role: "patient" }).onConflictDoNothing();

  const roles = (await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id))).map((r) => r.role);
  return { id: user.id, email: user.email, name: user.name, roles };
}

/** For API handlers: throws 401/403 instead of redirecting. */
export async function requireRole(...allowed: Role[]) {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Sign in required");
  if (allowed.length && !allowed.some((r) => user.roles.includes(r))) throw new HttpError(403, "Not allowed for your role");
  return user;
}

/** Wraps a route handler so HttpError becomes a JSON response and anything else a generic 500. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    await connection(); // outside try: Next's prerender signal must not be caught as an error
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      Sentry.captureException(e); // caught here, so Next's onRequestError never sees it
      return Response.json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}
