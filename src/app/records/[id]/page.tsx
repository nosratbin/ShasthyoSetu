import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser, HttpError } from "@/lib/auth/guard";
import { mayExplain, ownReport } from "@/server/records";
import { SiteHeader } from "@/components/site-header";
import { Skeleton } from "@/components/ui/skeleton";
import { FlaggedValues, formatDate, KIND_LABEL, SummaryText } from "@/components/records-view";
import { OpenFile, Summarize } from "@/components/records-actions";

export const metadata: Metadata = { title: "Report · ShasthyoSetu", robots: { index: false } };

export default function ReportPage({ params }: PageProps<"/records/[id]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Link href="/records" className="text-primary underline-offset-4 hover:underline">← My records</Link>
        <Suspense fallback={<Skeleton className="mt-6 h-96 w-full rounded-2xl" />}>
          <Report params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Report({ params }: Pick<PageProps<"/records/[id]">, "params">) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/sign-in");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  let data;
  try {
    data = await ownReport(user.id, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  }
  const { report, summaries } = data;
  const canExplain = mayExplain(report); // same rule the API enforces (docs/PROGRESS.md §6)
  const ordered = [...summaries].sort((a, b) => (a.lang === b.lang ? 0 : a.lang === "bn" ? -1 : 1));
  return (
    <article className="mt-6">
      <h1 className="text-4xl">{report.title}</h1>
      <p className="mt-2 text-muted-foreground">
        {KIND_LABEL[report.kind]} · {formatDate(report.createdAt)} · {Math.max(1, Math.round(report.sizeBytes / 1024))} KB
        {report.isDemo && " · Sample report with invented values"}
      </p>
      <div className="mt-6"><OpenFile endpoint={`/api/v1/records/reports/${report.id}`} /></div>

      <section aria-labelledby="explain-h" className="mt-10">
        <h2 id="explain-h" className="text-2xl">Plain-language explanation</h2>
        {canExplain ? (
          <>
            <p className="mt-2 text-muted-foreground">
              To write this, the file is sent to Google Gemini. It explains what was tested and marks values outside the lab&apos;s printed range. It does not diagnose.
            </p>
            <div className="mt-4"><Summarize reportId={report.id} has={summaries.map((s) => s.lang)} /></div>
          </>
        ) : (
          <p className="mt-2 rounded-xl bg-secondary p-4 text-muted-foreground">
            Explanations are available for sample reports only for now. Your own files are never sent to an AI service.
          </p>
        )}
        {ordered.map((s) => (
          <div key={s.id} className="mt-6 grid gap-4 rounded-2xl border border-hairline p-6">
            <p className="text-sm text-muted-foreground">{s.lang === "bn" ? "বাংলা" : "English"} · written by AI on {formatDate(s.createdAt)}</p>
            <SummaryText md={s.summaryMd} lang={s.lang} />
            <FlaggedValues values={s.flaggedValues} />
          </div>
        ))}
      </section>
    </article>
  );
}
