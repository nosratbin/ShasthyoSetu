import type { myRecords } from "@/server/records";

// Read-only views shared by the patient's and the doctor's pages.

export const KIND_LABEL: Record<string, string> = { lab: "Lab test", imaging: "Scan / X-ray", prescription_scan: "Prescription photo", other: "Other" };
const DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });
export const formatDate = (d: Date | string) => DATE.format(new Date(d));

type Flagged = { name: string; value: number; unit: string; low: number | null; high: number | null; flag: string };
const FLAG: Record<string, { label: string; cls: string }> = {
  high: { label: "Above range", cls: "bg-destructive/10 text-destructive" },
  low: { label: "Below range", cls: "bg-destructive/10 text-destructive" },
  normal: { label: "In range", cls: "bg-accent text-primary" },
  unknown: { label: "No range", cls: "bg-secondary text-muted-foreground" },
};

/** Summary text is plain paragraphs; a paragraph wrapped in ** is the disclaimer (bold). No HTML is ever rendered. */
export function SummaryText({ md, lang }: { md: string; lang: string }) {
  return (
    <div lang={lang} className="grid gap-3 text-lg leading-relaxed">
      {md.split(/\n{2,}/).map((p, i) => {
        const bold = /^\*\*([\s\S]+)\*\*$/.exec(p.trim());
        return bold ? <p key={i} className="font-semibold">{bold[1]}</p> : <p key={i}>{p}</p>;
      })}
    </div>
  );
}

export function FlaggedValues({ values }: { values: Flagged[] }) {
  if (!values.length) return null;
  const range = (v: Flagged) => (v.low == null && v.high == null ? "—" : `${v.low ?? "…"} – ${v.high ?? "…"}`);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left">
        <caption className="sr-only">Values found in the report, marked against the lab&apos;s own reference range</caption>
        <thead className="text-muted-foreground">
          <tr><th className="py-2 pr-4 font-normal">Test</th><th className="py-2 pr-4 font-normal">Result</th><th className="py-2 pr-4 font-normal">Lab range</th><th className="py-2 font-normal">Mark</th></tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {values.map((v, i) => (
            <tr key={i}>
              <td className="py-2 pr-4">{v.name}</td>
              <td className="py-2 pr-4 font-semibold tabular-nums">{v.value} <span className="font-normal text-muted-foreground">{v.unit}</span></td>
              <td className="py-2 pr-4 tabular-nums">{range(v)}</td>
              <td className="py-2"><span className={`rounded-full px-3 py-1 text-sm font-semibold ${FLAG[v.flag]?.cls}`}>{FLAG[v.flag]?.label ?? v.flag}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RecordList({ records, empty }: { records: Awaited<ReturnType<typeof myRecords>>; empty: string }) {
  if (!records.length) return <p className="rounded-2xl border border-hairline p-6 text-muted-foreground">{empty}</p>;
  return (
    <ul className="grid gap-4">
      {records.map((r) => (
        <li key={r.id} className="rounded-2xl border border-hairline p-5">
          <p className="text-lg font-semibold">{r.doctorName} <span className="font-normal text-muted-foreground">· {r.orgName} · {formatDate(r.visitAt)}</span></p>
          {r.diagnosisText && <p className="mt-2"><span className="text-muted-foreground">Doctor&apos;s assessment: </span>{r.diagnosisText}</p>}
          {r.notes && <p className="mt-2 whitespace-pre-line">{r.notes}</p>}
          {r.prescription && (
            <div className="mt-4 rounded-xl bg-secondary p-4">
              <p className="font-semibold">Prescription</p>
              <ul className="mt-2 grid gap-1">
                {r.prescription.items.map((it) => (
                  <li key={it.id}><b>{it.medicineName}</b> {it.dose} · {it.frequency} · {it.days} days</li>
                ))}
              </ul>
              {r.prescription.advice && <p className="mt-2 whitespace-pre-line">{r.prescription.advice}</p>}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
