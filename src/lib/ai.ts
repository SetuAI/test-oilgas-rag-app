import { openai } from "@ai-sdk/openai";
import { cosineSimilarity, embed, embedMany } from "ai";
import type { Chunk } from "./types";

// If OPENAI_API_KEY is set, call OpenAI directly; otherwise go through the
// Vercel AI Gateway (OIDC auth on Vercel, or AI_GATEWAY_API_KEY locally).
const direct = !!process.env.OPENAI_API_KEY;
export const CHAT_MODEL = direct
  ? openai(process.env.CHAT_MODEL ?? "gpt-4o")
  : process.env.CHAT_MODEL ?? "anthropic/claude-sonnet-4.5";
export const EMBED_MODEL = direct
  ? openai.embedding(process.env.EMBED_MODEL ?? "text-embedding-3-small")
  : process.env.EMBED_MODEL ?? "openai/text-embedding-3-small";
const DIMS = 256;

export async function embedChunks(chunks: Chunk[]): Promise<Chunk[]> {
  const { embeddings } = await embedMany({
    model: EMBED_MODEL,
    values: chunks.map((c) => c.text),
    dimensions: DIMS,
  });
  return chunks.map((c, i) => ({ ...c, emb: embeddings[i].map((x) => Math.round(x * 1e4) / 1e4) }));
}

export async function retrieve(query: string, chunks: Chunk[], k = 6) {
  const withEmb = chunks.filter((c) => c.emb?.length);
  if (!withEmb.length) {
    // lexical fallback
    const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
    return chunks
      .map((c) => ({ c, s: terms.filter((t) => c.text.toLowerCase().includes(t)).length }))
      .sort((a, b) => b.s - a.s).slice(0, k)
      .map(({ c, s }) => ({ source: c.source, text: c.text, score: s }));
  }
  const { embedding } = await embed({ model: EMBED_MODEL, value: query, dimensions: DIMS });
  return withEmb
    .map((c) => ({ c, s: cosineSimilarity(embedding, c.emb!) }))
    .sort((a, b) => b.s - a.s).slice(0, k)
    .map(({ c, s }) => ({ source: c.source, text: c.text, score: Math.round(s * 1000) / 1000 }));
}

export const FORMULA_RULES = `Formula rules: arithmetic over item KEYS exactly as listed (snake_case), operators + - * / ^ and parentheses, functions abs/min/max/round. No other identifiers. Values are evaluated per period column. Cash-flow outflows may already be negative - check signs in the data before writing formulas.`;
