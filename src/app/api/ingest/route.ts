import { generateText, Output } from "ai";
import { z } from "zod";
import { embedChunks, extractJson, FORMULA_RULES, getModels, type LlmConfig } from "@/lib/ai";
import { buildChunks, workbookDigest } from "@/lib/parse";
import { profileSchema, widgetSpecSchema, type Workbook } from "@/lib/types";
import { checkWidget } from "@/lib/validate";

export const maxDuration = 300;

const INSTRUCTIONS = `You are a senior financial analyst preparing an interactive analysis workspace for a CFO.
You are given a parsed financial workbook (any industry). First profile it. Then suggest 10-12 high-value interactive widgets tailored to THIS company's industry and the patterns in the data (e.g. for oil & gas: price/FX/tax sensitivities, unit costs per boe, government take, netbacks; for others: their own KPIs).
Mix widget types: include at least 2 scenario widgets with sliders, 1 waterfall, 1 heatmap, 1 kpi, 1 donut. Prefer derived metrics (margins, ratios, per-unit, conversion) over raw lines. Each 'why' must cite a concrete number.
${FORMULA_RULES}`;

const JSON_SHAPE = `Reply with ONLY a JSON object, no prose, shaped like:
{"profile":{"company":"","industry":"","currency_units":"","statements":[""],"summary":"","highlights":[""]},
 "suggestions":[{"type":"kpi|line|bar|stacked_bar|area|waterfall|donut|heatmap|table|scenario","title":"","why":"","periods":"quarters|years|all","period":"<period label for waterfall/donut, else empty>","series":[{"name":"","formula":"","unit":""}],"drivers":[{"key":"<item key>","label":"","min":-50,"max":50}]}]}
Waterfall: first series = starting total, following series = signed steps (costs negative). Scenario: series formulas must use the driver keys. drivers = [] for non-scenario widgets.`;

export async function POST(req: Request) {
  const { workbook, llm }: { workbook: Workbook; llm?: LlmConfig } = await req.json();
  if (!workbook?.items?.length) return Response.json({ error: "No numeric line items found in the workbook." }, { status: 400 });

  let models;
  try { models = getModels(llm); } catch (e) { return Response.json({ error: (e as Error).message }, { status: 400 }); }

  const digest = workbookDigest(workbook);
  const baseChunks = buildChunks(workbook);

  const analyse = async () => {
    if (models.structured) {
      const r = await generateText({
        model: models.chat,
        output: Output.object({ schema: z.object({ profile: profileSchema, suggestions: z.array(widgetSpecSchema) }) }),
        instructions: INSTRUCTIONS,
        prompt: digest,
      });
      return { ...r.output, usage: r.totalUsage };
    }
    const r = await generateText({ model: models.chat, instructions: `${INSTRUCTIONS}\n\n${JSON_SHAPE}`, prompt: digest, maxOutputTokens: 8000 });
    const raw = extractJson(r.text) as { profile: unknown; suggestions: unknown[] };
    const profile = profileSchema.parse(raw.profile);
    // keep each suggestion that validates; drop malformed ones
    const suggestions = (raw.suggestions ?? []).flatMap((s) => {
      const p = widgetSpecSchema.safeParse({ period: "", drivers: [], ...(s as object) });
      return p.success ? [p.data] : [];
    });
    return { profile, suggestions, usage: r.totalUsage };
  };

  const [analysis, chunks] = await Promise.all([
    analyse().then((out) => ({ out, error: null as string | null })).catch((e: Error & { statusCode?: number }) => ({
      out: null,
      error: e.statusCode === 401 || e.statusCode === 403 ? "the API key/token was rejected - check it in 'Connect model'." : e.message || String(e),
    })),
    embedChunks(models, baseChunks).catch(() => baseChunks), // lexical fallback if embeddings fail
  ]);

  if (!analysis.out)
    return Response.json({ profile: null, suggestions: [], chunks, warning: `AI analysis failed: ${analysis.error}` });
  const suggestions = analysis.out.suggestions
    .map((s, i) => ({ ...s, id: `s${i}` }))
    .filter((s) => checkWidget(workbook, s) === null);

  const u = analysis.out.usage;
  return Response.json({
    profile: analysis.out.profile, suggestions, chunks,
    usage: { input: u?.inputTokens ?? 0, output: u?.outputTokens ?? 0 },
  });
}
