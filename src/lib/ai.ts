import "server-only";

const base = () => `${process.env.NEON_AI_GATEWAY_BASE_URL}/v1`;
const headers = () => ({ Authorization: `Bearer ${process.env.NEON_AI_GATEWAY_TOKEN}`, "Content-Type": "application/json" });

export type GatewayModel = { id: string; enabled?: boolean; unavailable_reason?: string };

// Lists the branch's models; `enabled` is false until AI Gateway credits are bought.
export async function listModels(): Promise<GatewayModel[]> {
  const res = await fetch(`${base()}/models`, { headers: headers(), cache: "no-store" });
  if (!res.ok) throw new Error(`AI Gateway /models ${res.status}`);
  const body = await res.json();
  return body.data ?? [];
}
