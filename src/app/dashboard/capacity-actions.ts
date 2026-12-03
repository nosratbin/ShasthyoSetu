"use server";
import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { hospitals, orgMembers } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/guard";

export type CapacityState = { ok?: string; error?: string };

const Input = z.object({
  orgId: z.uuid(),
  bedsFree: z.coerce.number().int().min(0),
  icuFree: z.coerce.number().int().min(0),
});

/** Hospital admins report free beds/ICU for their own hospital only. */
export async function updateCapacity(_prev: CapacityState, form: FormData): Promise<CapacityState> {
  const user = await getCurrentUser();
  if (!user?.roles.includes("hospital_admin")) return { error: "Only hospital admins can update capacity." };

  const p = Input.safeParse(Object.fromEntries(form));
  if (!p.success) return { error: "Enter whole numbers of 0 or more." };

  const [h] = await db
    .select({ bedsTotal: hospitals.bedsTotal, icuTotal: hospitals.icuTotal })
    .from(hospitals)
    .innerJoin(orgMembers, and(eq(orgMembers.orgId, hospitals.orgId), eq(orgMembers.userId, user.id)))
    .where(eq(hospitals.orgId, p.data.orgId));
  if (!h) return { error: "You are not an admin of this hospital." };
  if (p.data.bedsFree > h.bedsTotal) return { error: `Free beds cannot exceed ${h.bedsTotal}.` };
  if (p.data.icuFree > h.icuTotal) return { error: `Free ICU beds cannot exceed ${h.icuTotal}.` };

  await db.update(hospitals)
    .set({ bedsFree: p.data.bedsFree, icuFree: p.data.icuFree, capacityUpdatedAt: new Date() })
    .where(eq(hospitals.orgId, p.data.orgId));
  refresh();
  return { ok: "Saved. The public ICU page now shows these numbers." };
}
