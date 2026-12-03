import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  accessLogs, diagnosticReports, healthCards, medicalRecords, organizations, patients, prescriptionItems, prescriptions, profiles, reportSummaries,
} from "@/db/schema";
import { HttpError, type Role } from "@/lib/auth/guard";
import { deleteObject, getObjectBytes, putObject, signedDownloadUrl } from "@/lib/storage";
import { geminiConfigured, geminiJson, geminiModel } from "@/lib/ai";
import { finalizeSummary, SUMMARY_JSON_SCHEMA, summaryPrompt, type Lang } from "./ai-guard";
import { myOrgs, openGrant } from "./consent";
import { normalizeHealthId } from "./consent-rules";
import { checkUpload, reportKey, type ReportKind } from "./records-rules";

// Records (docs/ARCHITECTURE.md §3): patients see all of their own; hospitals can add but not browse;
// doctors read and write only through an active grant, and every such access is logged by openGrant().

type Actor = { id: string; roles: Role[] };

const reportFields = {
  id: diagnosticReports.id, title: diagnosticReports.title, kind: diagnosticReports.kind, mime: diagnosticReports.mime,
  sizeBytes: diagnosticReports.sizeBytes, createdAt: diagnosticReports.createdAt, isDemo: diagnosticReports.isDemo,
  orgName: organizations.name, // null when the patient uploaded it
};

type UploadLog = { actorUserId: string; ip: string | null };

async function store(patientId: string, bytes: Uint8Array, meta: { title: string; kind: ReportKind; orgId: string | null; uploadedBy: string; isDemo?: boolean }, log?: UploadLog) {
  const check = checkUpload(bytes);
  if (!check.ok) throw new HttpError(400, check.error);
  const fileKey = reportKey(patientId, check.ext);
  await putObject(fileKey, bytes, check.mime);
  try {
    return await db.transaction(async (tx) => { // report and its access-log line are saved together or not at all
      const [r] = await tx.insert(diagnosticReports).values({
        patientId, orgId: meta.orgId, uploadedBy: meta.uploadedBy, title: meta.title, kind: meta.kind, fileKey,
        mime: check.mime, sizeBytes: check.size, sha256: check.sha256, isDemo: meta.isDemo ?? false,
      }).returning({ id: diagnosticReports.id });
      if (log) await tx.insert(accessLogs).values({ patientId, actorUserId: log.actorUserId, action: "report_upload", resource: "reports", ip: log.ip });
      return r;
    });
  } catch (e) {
    await deleteObject(fileKey).catch(() => {}); // don't leave an orphan file
    throw e;
  }
}

// ── Patient ──

export async function uploadOwnReport(patientId: string, bytes: Uint8Array, title: string, kind: ReportKind, isDemo = false) {
  await db.insert(patients).values({ userId: patientId }).onConflictDoNothing();
  return store(patientId, bytes, { title, kind, orgId: null, uploadedBy: patientId, isDemo });
}

export async function myReports(patientId: string) {
  const rows = await db.select(reportFields).from(diagnosticReports)
    .leftJoin(organizations, eq(organizations.id, diagnosticReports.orgId))
    .where(eq(diagnosticReports.patientId, patientId)).orderBy(desc(diagnosticReports.createdAt)).limit(100);
  const sums = rows.length
    ? await db.select({ reportId: reportSummaries.reportId, lang: reportSummaries.lang }).from(reportSummaries)
      .where(inArray(reportSummaries.reportId, rows.map((r) => r.id)))
    : [];
  return rows.map((r) => ({ ...r, summaries: sums.filter((s) => s.reportId === r.id).map((s) => s.lang) }));
}

export async function ownReportUrl(patientId: string, reportId: string) {
  const [r] = await db.select({ fileKey: diagnosticReports.fileKey }).from(diagnosticReports)
    .where(and(eq(diagnosticReports.id, reportId), eq(diagnosticReports.patientId, patientId)));
  if (!r) throw new HttpError(404, "Report not found");
  return signedDownloadUrl(r.fileKey);
}

export async function ownReport(patientId: string, reportId: string) {
  const [r] = await db.select().from(diagnosticReports)
    .where(and(eq(diagnosticReports.id, reportId), eq(diagnosticReports.patientId, patientId)));
  if (!r) throw new HttpError(404, "Report not found");
  const summaries = await db.select().from(reportSummaries).where(eq(reportSummaries.reportId, reportId));
  return { report: r, summaries };
}

/** Free-tier Gemini may be read by Google, so only fictional sample reports go unless GEMINI_PAID_TIER=true. */
export const mayExplain = (report: { isDemo: boolean }) =>
  geminiConfigured() && (report.isDemo || process.env.GEMINI_PAID_TIER === "true");

const RESUMMARIZE_AFTER_MS = 60 * 60_000; // each call is a (possibly billed) Gemini request: at most one per report+language per hour

/** Plain-language summary of the patient's own report. Free-tier Gemini may be read by Google, so only fictional
 *  sample reports are sent unless GEMINI_PAID_TIER=true (user decision, docs/PROGRESS.md §6). */
export async function summarizeReport(patientId: string, reportId: string, lang: Lang) {
  const { report } = await ownReport(patientId, reportId);
  if (!geminiConfigured()) throw new HttpError(503, "AI summaries are not set up on this server");
  if (!mayExplain(report)) {
    throw new HttpError(403, "AI summaries are only available for sample reports for now. Your own files are never sent to an AI service.");
  }
  const recent = (await db.select().from(reportSummaries)
    .where(and(eq(reportSummaries.reportId, reportId), eq(reportSummaries.lang, lang))))[0];
  if (recent && Date.now() - recent.createdAt.getTime() < RESUMMARIZE_AFTER_MS) return recent;
  const bytes = await getObjectBytes(report.fileKey);
  let raw: unknown;
  try {
    raw = await geminiJson(summaryPrompt(lang), [
      { inlineData: { mimeType: report.mime, data: Buffer.from(bytes).toString("base64") } },
      { text: "Summarize this report." },
    ], SUMMARY_JSON_SCHEMA);
  } catch (e) {
    console.error(e);
    throw new HttpError(502, "The AI service is busy. Please try again in a minute.");
  }
  const f = finalizeSummary(raw, lang);
  const row = { reportId, lang, summaryMd: f.summaryMd, flaggedValues: f.flaggedValues, model: geminiModel() };
  const [saved] = await db.insert(reportSummaries).values(row)
    .onConflictDoUpdate({ target: [reportSummaries.reportId, reportSummaries.lang], set: { ...row, createdAt: new Date() } })
    .returning();
  return saved;
}

export async function myRecords(patientId: string) {
  return recordsFor(patientId);
}

// ── Hospital staff: add to a patient's file, never list it ──

export async function uploadForPatient(actor: Actor, orgId: string, rawHealthId: string, bytes: Uint8Array, title: string, kind: ReportKind, ip: string | null) {
  const orgs = await myOrgs(actor);
  if (!orgs.some((o) => o.id === orgId)) throw new HttpError(403, "You are not staff at this hospital");
  const healthId = normalizeHealthId(rawHealthId);
  if (!healthId) throw new HttpError(400, "That is not a valid Health ID");
  const [card] = await db.select({ patientId: healthCards.patientId }).from(healthCards).where(eq(healthCards.healthId, healthId));
  if (!card) throw new HttpError(404, "No Health Card with that ID");
  return store(card.patientId, bytes, { title, kind, orgId, uploadedBy: actor.id }, { actorUserId: actor.id, ip });
}

// ── Doctor, through a grant ──

export async function grantReports(actor: Actor, grantId: string, ip: string | null) {
  const g = await openGrant(actor, grantId, "reports", "list", "reports", ip);
  return db.select(reportFields).from(diagnosticReports)
    .leftJoin(organizations, eq(organizations.id, diagnosticReports.orgId))
    .where(eq(diagnosticReports.patientId, g.patientId)).orderBy(desc(diagnosticReports.createdAt)).limit(100);
}

export async function grantReportUrl(actor: Actor, grantId: string, reportId: string, ip: string | null) {
  const g = await openGrant(actor, grantId, "reports", "download", "reports", ip);
  const [r] = await db.select({ fileKey: diagnosticReports.fileKey }).from(diagnosticReports)
    .where(and(eq(diagnosticReports.id, reportId), eq(diagnosticReports.patientId, g.patientId)));
  if (!r) throw new HttpError(404, "Report not found");
  return signedDownloadUrl(r.fileKey);
}

export async function grantRecords(actor: Actor, grantId: string, ip: string | null) {
  const g = await openGrant(actor, grantId, "prescriptions", "read", "prescriptions", ip);
  return recordsFor(g.patientId);
}

export type NewRecord = {
  notes?: string; diagnosisText?: string; advice?: string;
  items: { medicineName: string; dose: string; frequency: string; days: number }[];
};

/** A doctor writes a visit note and prescription while the patient's consent is active; it belongs to the grant's hospital. */
export async function createRecord(actor: Actor, grantId: string, input: NewRecord, ip: string | null) {
  if (!actor.roles.includes("doctor")) throw new HttpError(403, "Only doctors can write records");
  const g = await openGrant(actor, grantId, "summary", "write", "record", ip);
  return db.transaction(async (tx) => {
    const [rec] = await tx.insert(medicalRecords).values({
      patientId: g.patientId, doctorId: actor.id, orgId: g.orgId, grantId: g.id,
      notes: input.notes || null, diagnosisText: input.diagnosisText || null,
    }).returning({ id: medicalRecords.id });
    if (input.items.length || input.advice) {
      const [rx] = await tx.insert(prescriptions).values({ recordId: rec.id, advice: input.advice || null }).returning({ id: prescriptions.id });
      if (input.items.length) await tx.insert(prescriptionItems).values(input.items.map((i) => ({ ...i, prescriptionId: rx.id })));
    }
    return rec;
  });
}

async function recordsFor(patientId: string) {
  const recs = await db.select({
    id: medicalRecords.id, visitAt: medicalRecords.visitAt, notes: medicalRecords.notes, diagnosisText: medicalRecords.diagnosisText,
    doctorName: profiles.fullName, orgName: organizations.name,
  })
    .from(medicalRecords)
    .innerJoin(profiles, eq(profiles.userId, medicalRecords.doctorId))
    .innerJoin(organizations, eq(organizations.id, medicalRecords.orgId))
    .where(eq(medicalRecords.patientId, patientId))
    .orderBy(desc(medicalRecords.visitAt))
    .limit(50);
  if (!recs.length) return [];
  const rxs = await db.select({ id: prescriptions.id, recordId: prescriptions.recordId, advice: prescriptions.advice })
    .from(prescriptions).where(inArray(prescriptions.recordId, recs.map((r) => r.id)));
  const items = rxs.length
    ? await db.select().from(prescriptionItems).where(inArray(prescriptionItems.prescriptionId, rxs.map((x) => x.id)))
    : [];
  return recs.map((r) => {
    const rx = rxs.find((x) => x.recordId === r.id);
    return { ...r, prescription: rx ? { advice: rx.advice, items: items.filter((i) => i.prescriptionId === rx.id) } : null };
  });
}
