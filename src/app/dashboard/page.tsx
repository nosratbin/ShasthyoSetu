import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { formatDistanceToNowStrict } from "date-fns";
import { db } from "@/db";
import { hospitals, orgMembers, organizations } from "@/db/schema";
import { CapacityForm } from "./capacity-form";
import { getCurrentUser } from "@/lib/auth/guard";
import { ROLE_LABEL, ROLE_SECTIONS } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { UserButton } from "@/components/auth/user/user-button";
import { Skeleton } from "@/components/ui/skeleton";
import { SiteHeader } from "@/components/site-header";

export default function DashboardPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<Skeleton className="h-40 w-full rounded-xl" />}>
          <Dashboard />
        </Suspense>
      </main>
    </>
  );
}

async function Dashboard() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm break-all text-muted-foreground">Signed in as {user.email}</p>
          <h1 className="text-3xl break-words">Hello, {user.name || "there"}</h1>
        </div>
        <UserButton size="icon" className="shrink-0" />
      </header>

      {user.roles.map((role) => (
        <section key={role} className="mt-10">
          <h2 className="text-xl">{ROLE_LABEL[role]}</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ROLE_SECTIONS[role].map((s) => (
              <li key={s.title} className="rounded-xl border border-hairline bg-card p-6">
                <p className="font-semibold">{s.title}</p>
                {s.href ? (
                  <Link href={s.href} className="mt-3 inline-block font-semibold text-primary underline-offset-4 hover:underline">Open</Link>
                ) : (
                  <Badge variant="secondary" className="mt-3">Arrives in phase {s.phase}</Badge>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {user.roles.includes("hospital_admin") && <CapacityPanel userId={user.id} />}
    </>
  );
}

async function CapacityPanel({ userId }: { userId: string }) {
  const mine = await db
    .select({
      orgId: hospitals.orgId, name: organizations.name, bedsFree: hospitals.bedsFree, bedsTotal: hospitals.bedsTotal,
      icuFree: hospitals.icuFree, icuTotal: hospitals.icuTotal, updatedAt: hospitals.capacityUpdatedAt,
    })
    .from(orgMembers)
    .innerJoin(hospitals, eq(hospitals.orgId, orgMembers.orgId))
    .innerJoin(organizations, eq(organizations.id, orgMembers.orgId))
    .where(eq(orgMembers.userId, userId));

  return (
    <section id="capacity" className="mt-12">
      <h2 className="text-xl">Report beds & ICU</h2>
      <p className="mt-1 text-muted-foreground">Patients see these numbers with the time you saved them. Update whenever they change.</p>
      <div className="mt-4 grid gap-4">
        {mine.map(({ updatedAt, ...h }) => (
          <CapacityForm key={h.orgId} {...h} reported={updatedAt ? formatDistanceToNowStrict(updatedAt, { addSuffix: true }) : "never"} />
        ))}
        {!mine.length && <p>You are not linked to a hospital yet. Ask an administrator to add you.</p>}
      </div>
    </section>
  );
}
