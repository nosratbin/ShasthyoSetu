import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/guard";
import { myRecords, myReports } from "@/server/records";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, KIND_LABEL, RecordList } from "@/components/records-view";
import { ReportUpload } from "@/components/records-actions";

export const metadata: Metadata = { title: "My records · ShasthyoSetu", robots: { index: false } };

export default function RecordsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-4xl">My records</h1>
        <p className="mt-2 text-lg text-muted-foreground">
          Your test reports, visit notes and prescriptions. Only you can see them. A doctor sees them only while you allow it.
        </p>
        <Suspense fallback={<Skeleton className="mt-8 h-96 w-full rounded-2xl" />}>
          <Records />
        </Suspense>
      </main>
    </>
  );
}

async function Records() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const [reports, records] = await Promise.all([myReports(user.id), myRecords(user.id)]);
  return (
    <>
      <section aria-labelledby="reports-h" className="mt-10">
        <h2 id="reports-h" className="text-2xl">Test reports</h2>
        {reports.length ? (
          <ul className="mt-4 grid gap-3">
            {reports.map((r) => (
              <li key={r.id}>
                <Link href={`/records/${r.id}`} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-hairline p-5 hover:border-primary">
                  <div>
                    <p className="text-lg font-semibold">{r.title}</p>
                    <p className="text-muted-foreground">{KIND_LABEL[r.kind]} · {r.orgName ?? "Uploaded by you"} · {formatDate(r.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm">
                    {r.isDemo && <span className="rounded-full bg-secondary px-3 py-1 font-semibold text-muted-foreground">Sample</span>}
                    {r.summaries.length > 0 && <span className="rounded-full bg-accent px-3 py-1 font-semibold text-primary">Explained</span>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-2xl border border-hairline p-6 text-muted-foreground">No reports yet. Upload one below, or ask the hospital to add it to your Health ID.</p>
        )}
      </section>

      <section aria-labelledby="upload-h" className="mt-10">
        <h2 id="upload-h" className="text-2xl">Add a report</h2>
        <div className="mt-4"><ReportUpload endpoint="/api/v1/records/reports" /></div>
      </section>

      <section aria-labelledby="visits-h" className="mt-12">
        <h2 id="visits-h" className="text-2xl">Visits and prescriptions</h2>
        <div className="mt-4"><RecordList records={records} empty="No visit notes yet. Doctors add them when you see them with your consent." /></div>
      </section>
    </>
  );
}
