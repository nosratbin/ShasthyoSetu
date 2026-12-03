import { handle, requireRole } from "@/lib/auth/guard";
import { myReports, uploadOwnReport } from "@/server/records";
import { readUploadForm } from "@/server/records-rules";

// The patient's own reports (list) and upload (multipart: file, title, kind).
export const GET = handle(async () => Response.json(await myReports((await requireRole("patient")).id), { headers: { "Cache-Control": "no-store" } }));

export const POST = handle(async (req: Request) => {
  const user = await requireRole("patient");
  const up = await readUploadForm(await req.formData().catch(() => null));
  if ("error" in up) return Response.json({ error: up.error }, { status: 400 });
  return Response.json(await uploadOwnReport(user.id, up.bytes, up.title, up.kind), { status: 201 });
});
