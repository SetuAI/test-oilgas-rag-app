import { generateText, Output } from "ai";
import { z } from "zod";
import { CHAT_MODEL, embedChunks, FORMULA_RULES } from "@/lib/ai";
import { buildChunks, workbookDigest } from "@/lib/parse";
import { profileSchema, widgetSpecSchema, type Workbook } from "@/lib/types";
import { checkWidget } from "@/lib/validate";

export const maxDuration = 120;

export async function POST(req: Request) {
  const { workbook }: { workbook: Workbook } = await req.json();
  if (!workbook?.items?.length) return Response.json({ error: "No numeric line items found in the workbook." }, { status: 400 });

  const digest = workbookDigest(workbook);
  const [analysis, chunks] = await Promise.all([
    generateText({
      model: CHAT_MODEL,
      output: Output.object({
        schema: z.object({ profile: profileSchema, suggestions: z.array(widgetSpecSchema) }),
      }),
      instructions: `You are a senior financial analyst preparing an interactive analysis workspace for a CFO.
You are given a parsed financial workbook (any industry). First profile it. Then suggest 10-12 high-value interactive widgets tailored to THIS company's industry and the patterns in the data (e.g. for oil & gas: price/FX/tax sensitivities, unit costs per boe, government take, netbacks; for others: their own KPIs).
Mix widget types: include at least 2 scenario widgets with sliders, 1 waterfall, 1 heatmap, 1 kpi, 1 donut. Prefer derived metrics (margins, ratios, per-unit, conversion) over raw lines. Each 'why' must cite a concrete number.
${FORMULA_RULES}`,
      prompt: digest,
    }).then((r) => ({ out: r.output, error: null as string | null }))
      .catch((e: Error) => ({ out: null, error: e.message })),
    embedChunks(buildChunks(workbook)).catch(() => buildChunks(workbook)), // lexical fallback if embeddings fail
  ]);

  if (!analysis.out)
    return Response.json({ profile: null, suggestions: [], chunks, warning: `AI analysis unavailable: ${analysis.error}` });
  const out = analysis.out;
  const suggestions = out.suggestions
    .map((s, i) => ({ ...s, id: `s${i}` }))
    .filter((s) => checkWidget(workbook, s) === null);

  return Response.json({ profile: out.profile, suggestions, chunks });
}
