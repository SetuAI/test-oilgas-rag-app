import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  tool,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { FORMULA_RULES, getModels, retrieve, type LlmConfig } from "@/lib/ai";
import { safeEvaluate } from "@/lib/formula";
import type { Chunk, Profile, Workbook } from "@/lib/types";
import { widgetSpecSchema } from "@/lib/types";
import { checkWidget } from "@/lib/validate";

export const maxDuration = 120;

export async function POST(req: Request) {
  const { messages, workbook, chunks, profile, llm }: {
    messages: UIMessage[]; workbook: Workbook; chunks: Chunk[]; profile?: Profile; llm?: LlmConfig;
  } = await req.json();

  if (!workbook?.items?.length)
    return Response.json({ error: "Upload a workbook first." }, { status: 400 });

  let models;
  try { models = getModels(llm); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }

  const result = streamText({
    model: models.chat,
    instructions: `You are an agentic financial analyst for a CFO, working on the uploaded workbook "${workbook.fileName}".
${profile ? `Company profile: ${JSON.stringify(profile)}` : ""}
Periods available: ${workbook.periods.join(", ")}.
Workflow: use search_workbook to find relevant line items and their keys (RAG), get_series/compute to get exact numbers, and build_widget when a chart or what-if would help. Never invent numbers - every figure must come from a tool result. Cite sources as (Sheet › Line item). Be concise and CFO-ready: lead with the answer, then 2-4 bullet drivers.
${FORMULA_RULES}`,
    messages: await convertToModelMessages(messages),
    stopWhen: isStepCount(8),
    tools: {
      search_workbook: tool({
        description: "Semantic search over every line item and note in the workbook. Returns matching chunks with item keys and values.",
        inputSchema: z.object({ query: z.string(), k: z.number().min(1).max(15).default(6) }),
        execute: async ({ query, k }) => retrieve(models, query, chunks ?? [], k),
      }),
      list_items: tool({
        description: "List item keys and labels, optionally filtered by sheet name.",
        inputSchema: z.object({ sheet: z.string().optional() }),
        execute: async ({ sheet }) =>
          workbook.items
            .filter((i) => !sheet || i.sheet.toLowerCase().includes(sheet.toLowerCase()))
            .map((i) => `${i.key} | ${i.sheet} | ${i.label}`),
      }),
      get_series: tool({
        description: "Get exact values for item keys across all periods.",
        inputSchema: z.object({ keys: z.array(z.string()) }),
        execute: async ({ keys }) =>
          keys.map((k) => {
            const it = workbook.items.find((i) => i.key === k);
            return it ? { key: k, source: `${it.sheet} › ${it.label}`, values: it.values } : { key: k, error: "unknown key" };
          }),
      }),
      compute: tool({
        description: "Evaluate a formula over item keys for every period, optionally with % shocks to keys (what-if).",
        inputSchema: z.object({
          formula: z.string(),
          shocks: z.record(z.string(), z.number()).optional().describe("item key -> % change, e.g. {brent_average_usd_bbl: -20}"),
        }),
        execute: async ({ formula, shocks }) => safeEvaluate(workbook, formula, undefined, shocks ?? {}),
      }),
      build_widget: tool({
        description: "Create an interactive chart/scenario widget that is rendered for the user. Returns an error to fix if formulas are invalid.",
        inputSchema: widgetSpecSchema,
        execute: async (spec) => {
          const err = checkWidget(workbook, spec);
          return err ? { ok: false, error: err } : { ok: true, spec: { ...spec, id: `w${Date.now()}` } };
        },
      }),
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // send token usage to the browser so the usage widget can log it
      messageMetadata: ({ part }) =>
        part.type === "finish"
          ? { usage: { input: part.totalUsage.inputTokens ?? 0, output: part.totalUsage.outputTokens ?? 0 } }
          : undefined,
    }),
  });
}
