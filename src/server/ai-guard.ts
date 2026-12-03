// AI safety rules (docs/ARCHITECTURE.md §7), pure and tested in tests/records.test.ts.
// The model only extracts and explains; flags and disclaimers are decided here.
import { z } from "zod";

export type Lang = "bn" | "en";

// ── Emergency phrases (English + Bangla). Phase 9's assistant reuses this before any model call. ──
const EMERGENCY = [
  /chest pain/i, /can'?t breathe|cannot breathe|difficulty breathing|short(ness)? of breath/i, /unconscious|passed out|fainted/i,
  /heavy bleeding|bleeding (a lot|heavily)/i, /stroke|face drooping|slurred speech/i, /seizure|convulsion/i,
  /suicid|kill myself|end my life|self[- ]harm/i,
  /বুকে ব্যথা/, /শ্বাস (নিতে )?(কষ্ট|পারছি না|বন্ধ)/, /অজ্ঞান/, /প্রচুর রক্ত/, /স্ট্রোক/, /খিঁচুনি/, /আত্মহত্যা|মরে যেতে চাই/,
];
export const isEmergency = (text: string) => EMERGENCY.some((r) => r.test(text));

// ── What the model must return. Anything else is rejected. ──
export const ExtractedValue = z.object({
  name: z.string().min(1).max(80),
  value: z.number().finite(),
  unit: z.string().max(30),
  low: z.number().finite().nullable(), // the lab's printed reference range, if any
  high: z.number().finite().nullable(),
});
export const ModelSummary = z.object({
  summary: z.string().min(1).max(4000), // plain-language explanation of what was tested
  values: z.array(ExtractedValue).max(80),
});
export type ModelSummary = z.infer<typeof ModelSummary>;

/** High/low decided by code against the lab's own range, never by the model. */
export function flagValue(v: z.infer<typeof ExtractedValue>): "low" | "high" | "normal" | "unknown" {
  if (v.low == null && v.high == null) return "unknown";
  if (v.low != null && v.value < v.low) return "low";
  if (v.high != null && v.value > v.high) return "high";
  return "normal";
}

// Words a summary must not contain: diagnosis or treatment language. On a hit the summary is replaced, not shown.
// Bangla has no \b and its own digits (০-৯), so those patterns match phrases. Lab units like mg/dL stay allowed.
const FORBIDDEN = [
  /\byou (may |might |could |probably )?have\b/i, /\bdiagnos/i, /\bprescri/i, /\btake \d+\s?(mg|tablet)/i, /\bstop taking\b/i,
  /আপনার .{0,40}(রোগ|ডায়াবেটিস|রক্তস্বল্পতা|সংক্রমণ|ক্যান্সার|সমস্যা) (আছে|হয়েছে|থাকতে পারে)/, /রোগ নির্ণয়/,
  /[০-৯\d]+\s?(মিগ্রা|মিলিগ্রাম|ট্যাবলেট|ক্যাপসুল)[^।]{0,30}(খান|সেবন|নিন)/, /ওষুধ\s?(খান|নিন|সেবন)/, /সেবন করুন/, /(খাওয়া|সেবন) বন্ধ করুন/,
];

export const DISCLAIMER: Record<Lang, string> = {
  en: "This is not a diagnosis. Please discuss these results with your doctor.",
  bn: "এটি রোগ নির্ণয় নয়। এই ফলাফল নিয়ে আপনার ডাক্তারের সঙ্গে কথা বলুন।",
};
const FALLBACK: Record<Lang, string> = {
  en: "We could not produce a safe plain-language summary for this report. The values below are marked against the lab's own reference ranges.",
  bn: "এই রিপোর্টের নিরাপদ সহজ ব্যাখ্যা তৈরি করা যায়নি। নিচের মানগুলো ল্যাবের নিজস্ব স্বাভাবিক সীমার সঙ্গে মিলিয়ে চিহ্নিত করা হয়েছে।",
};

/** Validates raw model output and returns what may be stored and shown. */
export function finalizeSummary(raw: unknown, lang: Lang) {
  const parsed = ModelSummary.safeParse(raw);
  const values = parsed.success ? parsed.data.values.map((v) => ({ ...v, flag: flagValue(v) })) : [];
  const text = parsed.success && !FORBIDDEN.some((r) => r.test(parsed.data.summary)) ? parsed.data.summary.trim() : FALLBACK[lang];
  return { ok: parsed.success, summaryMd: `${text}\n\n**${DISCLAIMER[lang]}**`, flaggedValues: values };
}

export function summaryPrompt(lang: Lang) {
  const language = lang === "bn" ? "Bangla (Bengali script), simple everyday words" : "plain English at a 12-year-old reading level";
  return [
    "You help a patient understand a medical test report they uploaded. Explain only what was tested and what each measurement is for.",
    "Rules: do not diagnose, do not name diseases the patient may have, do not suggest medicines, doses or treatment, do not say whether results are good or bad.",
    "List every numeric result with its unit and the reference range printed on the report (null if none is printed). Copy numbers exactly.",
    `Write the summary in ${language}. Keep it under 150 words. If the file is not a medical report, say so in one sentence and return no values.`,
    "Do not add a disclaimer; the app adds one.",
  ].join("\n");
}

/** JSON schema sent to the model (mirrors ModelSummary). */
export const SUMMARY_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    values: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" }, value: { type: "number" }, unit: { type: "string" },
          low: { type: "number", nullable: true }, high: { type: "number", nullable: true },
        },
        required: ["name", "value", "unit", "low", "high"],
      },
    },
  },
  required: ["summary", "values"],
} as const;
