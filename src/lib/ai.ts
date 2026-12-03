import "server-only";

// Google Gemini (generateContent, v1beta). Free-tier prompts may be read by Google, so callers gate what is sent
// (see summarizeReport in src/server/records.ts).
const BASE = "https://generativelanguage.googleapis.com/v1beta";
export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY;

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** One JSON-mode call; returns the parsed JSON the model produced (validate it before use). */
export async function geminiJson(system: string, parts: Part[], schema: object, retry = true): Promise<unknown> {
  const res = await fetch(`${BASE}/models/${geminiModel()}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(60_000),
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  if ((res.status === 503 || res.status === 429) && retry) { // free tier is often briefly overloaded: one retry
    await new Promise((r) => setTimeout(r, 3000));
    return geminiJson(system, parts, schema, false);
  }
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${body?.error?.status ?? "error"}`);
  const text = body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  try { return JSON.parse(text); } catch { return null; } // finalizeSummary treats null as malformed
}

/** Cheap reachability check for the smoke test (reads the model's metadata; no prompt is sent). */
export async function geminiPing() {
  const res = await fetch(`${BASE}/models/${geminiModel()}`, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY! }, cache: "no-store" });
  if (!res.ok) throw new Error(`Gemini model ${geminiModel()} → ${res.status}`);
  return geminiModel();
}
