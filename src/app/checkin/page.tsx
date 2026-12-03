import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myOrgs } from "@/server/consent";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckIn } from "./checkin-client";

export const metadata: Metadata = { title: "Patient check-in · ShasthyoSetu" };

export default function CheckInPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">Patient check-in</h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Scan the patient&apos;s Health Card. You will see only their name, Health ID and age. The doctor gets access to records
          only after the patient agrees.
        </p>
        <Suspense fallback={<Skeleton className="mt-8 h-72 w-full rounded-2xl" />}>
          <Load />
        </Suspense>
      </main>
    </>
  );
}

async function Load() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const allowed = user.roles.some((r) => r === "hospital_staff" || r === "hospital_admin" || r === "doctor");
  const orgs = allowed ? await myOrgs(user) : [];
  if (!orgs.length) {
    return <p className="mt-8 rounded-2xl border border-hairline p-6 text-lg">Check-in is for hospital staff. Ask your hospital administrator to add you.</p>;
  }
  return <CheckIn orgs={orgs} canUpload={user.roles.some((r) => r === "hospital_staff" || r === "hospital_admin")} />;
}
