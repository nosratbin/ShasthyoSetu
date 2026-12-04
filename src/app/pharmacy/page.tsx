import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myPharmacies, pharmacyHolds, pharmacyStock } from "@/server/medicine";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PharmacyBoard } from "./pharmacy-board";

export const metadata: Metadata = { title: "Pharmacy stock and holds · ShasthyoSetu" };

export default function PharmacyPage({ searchParams }: PageProps<"/pharmacy">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        <Suspense fallback={<Skeleton className="h-96 w-full rounded-2xl" />}>
          <Board searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function Board({ searchParams }: Pick<PageProps<"/pharmacy">, "searchParams">) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  if (!user.roles.includes("pharmacy")) redirect("/dashboard");
  const shops = await myPharmacies(user.id);
  if (!shops.length) return <p className="text-lg">You are not linked to a pharmacy yet. Ask an administrator to add you.</p>;
  const raw = (await searchParams).org;
  const shop = shops.find((s) => s.id === raw) ?? shops[0];
  const [stock, holds] = await Promise.all([pharmacyStock(user.id, shop.id), pharmacyHolds(user.id, shop.id)]);
  return <PharmacyBoard shops={shops} shopId={shop.id} stock={stock} holds={holds} />;
}
