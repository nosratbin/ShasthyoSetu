import { z } from "zod";
import { handle, requireRole } from "@/lib/auth/guard";
import { clientIp } from "@/server/consent";
import { uploadForPatient } from "@/server/records";
import { readUploadForm } from "@/server/records-rules";

// Hospital staff add a report to a patient's file by Health ID (multipart: orgId, healthId, file, title, kind).
// They cannot list the file afterwards; the patient sees the upload in their access history.
export const POST = handle(async (req: Request) => {
  const actor = await requireRole("hospital_staff", "hospital_admin");
  const up = await readUploadForm(await req.formData().catch(() => null));
  if ("error" in up) return Response.json({ error: up.error }, { status: 400 });
  const orgId = z.uuid().safeParse(up.form.get("orgId"));
  const healthId = String(up.form.get("healthId") ?? "");
  if (!orgId.success || !healthId) return Response.json({ error: "Send orgId and healthId" }, { status: 400 });
  const r = await uploadForPatient(actor, orgId.data, healthId, up.bytes, up.title, up.kind, clientIp(req.headers));
  return Response.json({ id: r.id }, { status: 201 });
});
