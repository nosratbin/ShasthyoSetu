import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myDonor, requestsForDonor } from "@/server/blood";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { DonorForm, DonorRequests } from "./donor-client";

export const metadata: Metadata = { title: "Blood donor · ShasthyoSetu" };

export default function DonorPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">Blood donor</h1>
        <p className="mt-2 max-w-2xl text-lg text-muted-foreground">
          People nearby see only your blood group and area. When someone needs your group, you decide: your number goes only to
          that requester, and only if you say yes and allow contact.
        </p>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Content />
        </Suspense>
      </main>
    </>
  );
}

async function Content() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in?redirectTo=%2Fdonor");
  const donor = await myDonor(user.id);
  const feed = donor ? await requestsForDonor(user.id) : null;
  return (
    <>
      <DonorForm donor={donor} />
      {feed && <DonorRequests canDonateNow={feed.canDonateNow} requests={feed.requests} />}
    </>
  );
}
