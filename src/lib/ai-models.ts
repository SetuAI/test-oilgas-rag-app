/** Model connection chosen by the user in the UI (kept in their browser only). */
export type LlmConfig = { provider: "openai" | "huggingface"; apiKey: string; model: string };

export const QWEN_MODELS = [
  "Qwen/Qwen3-235B-A22B-Instruct-2507",
  "Qwen/Qwen2.5-72B-Instruct",
  "Qwen/Qwen3-32B",
  "Qwen/Qwen2.5-Coder-32B-Instruct",
];
export const OPENAI_MODELS = ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-mini"];

