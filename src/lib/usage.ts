// Token usage log, kept in the browser (localStorage). One event per AI call.
export type UsageEvent = {
  ts: number;
  kind: "question" | "analysis";
  provider: string;
  model: string;
  input: number;
  output: number;
};

const KEY = "usage_log_v1";
const MAX_AGE = 90 * 24 * 3600 * 1000;

export function loadUsage(): UsageEvent[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}

export function recordUsage(e: UsageEvent): UsageEvent[] {
  const all = [...loadUsage(), e].filter((x) => x.ts > Date.now() - MAX_AGE);
  localStorage.setItem(KEY, JSON.stringify(all));
  return all;
}

export function clearUsage() { localStorage.removeItem(KEY); }

// Estimated USD per 1M tokens [input, output]. Public list prices; edit as they change.
export const PRICES: Record<string, [number, number]> = {
  "gpt-4o": [2.5, 10],
  "gpt-4o-mini": [0.15, 0.6],
  "gpt-4.1": [2, 8],
  "gpt-4.1-mini": [0.4, 1.6],
};

export const cost = (e: Pick<UsageEvent, "model" | "input" | "output">) => {
  const p = PRICES[e.model];
  return p ? (e.input * p[0] + e.output * p[1]) / 1e6 : null; // null = unknown (e.g. HF providers)
};
