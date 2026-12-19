import { createOpenAI } from "@ai-sdk/openai";
import { cosineSimilarity, embed, embedMany, type LanguageModel } from "ai";
import type { Chunk } from "./types";

import { type LlmConfig, QWEN_MODELS } from "./ai-models";
export type { LlmConfig };

const HF_BASE = "https://router.huggingface.co/v1";
const HF_EMBED = "sentence-transformers/all-MiniLM-L6-v2";
const DIMS = 256;

export type Models = {
  chat: LanguageModel;
  /** true if the model reliably supports JSON-schema structured output */
  structured: boolean;
  embedMany: (texts: string[]) => Promise<number[][]>;
};

export function getModels(cfg?: LlmConfig | null): Models {
  if (!cfg?.apiKey) {
    // Server-side fallback: env key, else Vercel AI Gateway.
    if (process.env.OPENAI_API_KEY)
      return getModels({ provider: "openai", apiKey: process.env.OPENAI_API_KEY, model: process.env.CHAT_MODEL ?? "gpt-4o" });
    throw new Error("No model connected. Click 'Connect model' and add an OpenAI API key or a Hugging Face token.");
  }
  if (cfg.provider === "openai") {
    const p = createOpenAI({ apiKey: cfg.apiKey });
    const em = p.embedding("text-embedding-3-small");
    return {
      chat: p.chat(cfg.model || "gpt-4o"),
      structured: true,
      embedMany: async (values) => (await embedMany({ model: em, values, dimensions: DIMS })).embeddings,
    };
  }
  const p = createOpenAI({ apiKey: cfg.apiKey, baseURL: HF_BASE, name: "huggingface" });
  return {
    chat: p.chat(cfg.model || QWEN_MODELS[0]),
    structured: false,
    embedMany: (texts) => hfEmbed(cfg.apiKey, texts),
  };
}

async function hfEmbed(token: string, texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 64) {
    const res = await fetch(`https://router.huggingface.co/hf-inference/models/${HF_EMBED}/pipeline/feature-extraction`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: texts.slice(i, i + 64) }),
    });
    if (!res.ok) throw new Error(`HF embeddings ${res.status}`);
    out.push(...((await res.json()) as number[][]));
  }
  return out;
}

export async function embedChunks(models: Models, chunks: Chunk[]): Promise<Chunk[]> {
  const embs = await models.embedMany(chunks.map((c) => c.text));
  return chunks.map((c, i) => ({ ...c, emb: embs[i].map((x) => Math.round(x * 1e4) / 1e4) }));
}

export async function retrieve(models: Models, query: string, chunks: Chunk[], k = 6) {
  const withEmb = chunks.filter((c) => c.emb?.length);
  let qEmb: number[] | null = null;
  if (withEmb.length) qEmb = await models.embedMany([query]).then((e) => e[0]).catch(() => null);
  if (!qEmb || qEmb.length !== withEmb[0].emb!.length) {
    // lexical fallback
    const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
    return chunks
      .map((c) => ({ c, s: terms.filter((t) => c.text.toLowerCase().includes(t)).length }))
      .sort((a, b) => b.s - a.s).slice(0, k)
      .map(({ c, s }) => ({ source: c.source, text: c.text, score: s }));
  }
  return withEmb
    .map((c) => ({ c, s: cosineSimilarity(qEmb!, c.emb!) }))
    .sort((a, b) => b.s - a.s).slice(0, k)
    .map(({ c, s }) => ({ source: c.source, text: c.text, score: Math.round(s * 1000) / 1000 }));
}

/** Pull the first JSON object out of a model's text reply. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{"), end = body.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("Model did not return JSON");
  return JSON.parse(body.slice(start, end + 1));
}

export const FORMULA_RULES = `Formula rules: arithmetic over item KEYS exactly as listed (snake_case), operators + - * / ^ and parentheses, functions abs/min/max/round. No other identifiers. Values are evaluated per period column. Cash-flow outflows may already be negative - check signs in the data before writing formulas.`;
