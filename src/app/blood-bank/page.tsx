import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { bloodAvailability, driveOrgs, myBanks } from "@/server/blood";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { BankUnits, DriveForm } from "./bank-client";

export const metadata: Metadata = { title: "Blood bank · ShasthyoSetu" };

export default function BloodBankPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
          <Content />
        </Suspense>
      </main>
    </>
  );
}

async function Content() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in?redirectTo=%2Fblood-bank");
  if (!user.roles.some((r) => r === "blood_bank" || r === "hospital_admin" || r === "hospital_staff")) redirect("/dashboard");
  const [banks, orgs, all] = await Promise.all([myBanks(user.id), driveOrgs(user.id), bloodAvailability()]);
  return (
    <>
      <h1 className="text-4xl">{banks.length ? "Blood bank" : "Donation drives"}</h1>
      {banks.map((b) => {
        const row = all.find((x) => x.id === b.id);
        return <BankUnits key={b.id} bankId={b.id} name={b.name} units={row?.units ?? {}} updatedAt={row?.updatedAt ?? null} />;
      })}
      {orgs.length > 0 ? <DriveForm orgs={orgs} /> : <p className="mt-6 text-lg">You are not linked to a blood bank or hospital yet.</p>}
    </>
  );
}
