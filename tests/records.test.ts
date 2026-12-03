import { describe, expect, it } from "vitest";
import { checkUpload, MAX_UPLOAD_BYTES, reportKey, sniffType } from "../src/server/records-rules";
import { DISCLAIMER, finalizeSummary, flagValue, isEmergency } from "../src/server/ai-guard";

const bytes = (head: number[], size = 64) => { const b = new Uint8Array(size); b.set(head); return b; };
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0];

describe("upload validation", () => {
  it("detects PDF, PNG and JPEG from their first bytes", () => {
    expect(sniffType(bytes(PDF))?.mime).toBe("application/pdf");
    expect(sniffType(bytes(PNG))?.mime).toBe("image/png");
    expect(sniffType(bytes(JPG))?.mime).toBe("image/jpeg");
  });
  it("rejects other files even if named .pdf", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script>");
    expect(checkUpload(html)).toEqual({ ok: false, error: "Only PDF, JPG and PNG files are accepted" });
  });
  it("rejects empty and oversized files", () => {
    expect(checkUpload(new Uint8Array())).toMatchObject({ ok: false });
    expect(checkUpload(bytes(PDF, MAX_UPLOAD_BYTES + 1))).toMatchObject({ ok: false, error: expect.stringMatching(/larger/) });
  });
  it("hashes accepted files", () => {
    const r = checkUpload(bytes(PDF));
    expect(r.ok && r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("makes storage keys without the patient id or filename", () => {
    const k = reportKey("user-abc", "pdf");
    expect(k).toMatch(/^reports\/[0-9a-f]{16}\/[0-9a-f-]{36}\.pdf$/);
    expect(k).not.toContain("user-abc");
  });
});

describe("AI guard", () => {
  it("flags values against the lab's range in code", () => {
    expect(flagValue({ name: "Hb", value: 10, unit: "g/dL", low: 12, high: 15.5 })).toBe("low");
    expect(flagValue({ name: "Glucose", value: 9.1, unit: "mmol/L", low: 3.9, high: 7.8 })).toBe("high");
    expect(flagValue({ name: "Na", value: 140, unit: "mmol/L", low: 135, high: 145 })).toBe("normal");
    expect(flagValue({ name: "X", value: 1, unit: "", low: null, high: null })).toBe("unknown");
    expect(flagValue({ name: "HbA1c", value: 7, unit: "%", low: null, high: 5.7 })).toBe("high");
  });
  it("always appends the disclaimer", () => {
    const r = finalizeSummary({ summary: "This test measures blood sugar.", values: [] }, "en");
    expect(r.ok).toBe(true);
    expect(r.summaryMd).toContain(DISCLAIMER.en);
    expect(finalizeSummary({ summary: "এই পরীক্ষায় রক্তের শর্করা মাপা হয়।", values: [] }, "bn").summaryMd).toContain(DISCLAIMER.bn);
  });
  it("replaces summaries that diagnose or prescribe", () => {
    const r = finalizeSummary({ summary: "You have diabetes. Take 500 mg metformin.", values: [] }, "en");
    expect(r.summaryMd).not.toMatch(/diabetes|metformin/);
    expect(r.summaryMd).toContain(DISCLAIMER.en);
  });
  it("replaces Bangla summaries that diagnose or prescribe", () => {
    for (const bad of ["আপনার ডায়াবেটিস আছে। ৫০০ মিগ্রা মেটফরমিন খান।", "এই ওষুধ খান", "আপনার রক্তস্বল্পতা থাকতে পারে"]) {
      const r = finalizeSummary({ summary: bad, values: [] }, "bn");
      expect(r.summaryMd).not.toContain(bad);
      expect(r.summaryMd).toContain(DISCLAIMER.bn);
    }
    const ok = "এই পরীক্ষায় রক্তের হিমোগ্লোবিন ও শর্করা মাপা হয়েছে। হিমোগ্লোবিন রক্তে অক্সিজেন বহন করে।";
    expect(finalizeSummary({ summary: ok, values: [] }, "bn").summaryMd).toContain(ok);
  });
  it("rejects malformed model output but stays safe", () => {
    const r = finalizeSummary({ summary: 42, values: "nope" }, "en");
    expect(r.ok).toBe(false);
    expect(r.flaggedValues).toEqual([]);
    expect(r.summaryMd).toContain(DISCLAIMER.en);
  });
  it("adds code-decided flags to extracted values", () => {
    const r = finalizeSummary({ summary: "Blood count.", values: [{ name: "Hb", value: 10, unit: "g/dL", low: 12, high: 15.5 }] }, "en");
    expect(r.flaggedValues[0].flag).toBe("low");
  });
  it("detects emergency phrases in English and Bangla", () => {
    expect(isEmergency("I have chest pain since morning")).toBe(true);
    expect(isEmergency("my father can't breathe")).toBe(true);
    expect(isEmergency("বুকে ব্যথা করছে")).toBe(true);
    expect(isEmergency("শ্বাস নিতে কষ্ট হচ্ছে")).toBe(true);
    expect(isEmergency("what does HbA1c mean?")).toBe(false);
  });
});

import { scrub } from "../src/lib/sentry-options";
describe("Sentry scrubbing", () => {
  it("masks emergency tokens and Health IDs anywhere in an event", () => {
    const e = { request: { url: "https://x.app/e/AbCdEfGhIjKlMnOpQrStUv" }, message: "No card SS-1234-5678-9012", breadcrumbs: [{ data: { to: "/e/AbCdEfGhIjKlMnOpQrStUv" } }] };
    const s = JSON.stringify(scrub(e));
    expect(s).not.toMatch(/AbCdEfGhIjKlMnOpQrStUv|1234-5678-9012/);
    expect(s).toContain("/e/[token]");
    expect(s).toContain("SS-[health-id]");
  });
});
