// Pure upload rules (no DB, no storage). Tested in tests/records.test.ts.
import { createHash, randomUUID } from "node:crypto";

// shortcut: Vercel functions cap request bodies at ~4.5 MB, so uploads go through the Route Handler with a 4 MB limit;
// switch to presigned PUT + a server-side confirm step if larger scans are needed (the DB allows up to 10 MB).
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const REPORT_KINDS = ["lab", "imaging", "prescription_scan", "other"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

const SIGNATURES: { mime: string; ext: string; bytes: number[] }[] = [
  { mime: "application/pdf", ext: "pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { mime: "image/png", ext: "png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: "image/jpeg", ext: "jpg", bytes: [0xff, 0xd8, 0xff] },
];

/** Type from the file's first bytes; the browser's claimed type is ignored. */
export function sniffType(bytes: Uint8Array) {
  return SIGNATURES.find((s) => s.bytes.every((b, i) => bytes[i] === b)) ?? null;
}

export type UploadCheck =
  | { ok: true; mime: string; ext: string; sha256: string; size: number }
  | { ok: false; error: string };

export function checkUpload(bytes: Uint8Array, max = MAX_UPLOAD_BYTES): UploadCheck {
  if (!bytes.length) return { ok: false, error: "The file is empty" };
  if (bytes.length > max) return { ok: false, error: `The file is larger than ${Math.round(max / 1024 / 1024)} MB` };
  const t = sniffType(bytes);
  if (!t) return { ok: false, error: "Only PDF, JPG and PNG files are accepted" };
  return { ok: true, mime: t.mime, ext: t.ext, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
}

/** Server-made object key: never derived from the uploaded filename. */
export const reportKey = (patientId: string, ext: string) =>
  `reports/${createHash("sha256").update(patientId).digest("hex").slice(0, 16)}/${randomUUID()}.${ext}`;

/** Reads `file`, `title` and `kind` from an upload form; the bytes are checked later by checkUpload. */
export async function readUploadForm(form: FormData | null) {
  const file = form?.get("file");
  const title = String(form?.get("title") ?? "").trim();
  const kind = String(form?.get("kind") ?? "");
  if (!(file instanceof Blob)) return { error: "Choose a file" } as const;
  if (file.size > MAX_UPLOAD_BYTES) return { error: `The file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB` } as const;
  if (!title || title.length > 120) return { error: "Give the report a title (up to 120 characters)" } as const;
  if (!(REPORT_KINDS as readonly string[]).includes(kind)) return { error: "Choose a report type" } as const;
  return { bytes: new Uint8Array(await file.arrayBuffer()), title, kind: kind as ReportKind, form: form! };
}
