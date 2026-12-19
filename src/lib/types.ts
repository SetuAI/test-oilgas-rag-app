import { z } from "zod";

export type Item = {
  key: string; // unique identifier used in formulas
  label: string;
  sheet: string;
  section?: string;
  values: Record<string, number | null>; // period -> value
};

export type Workbook = {
  fileName: string;
  periods: string[];
  items: Item[];
  notes: { sheet: string; text: string }[];
};

export type Chunk = { id: string; text: string; source: string; emb?: number[] };

export const seriesSchema = z.object({
  name: z.string().describe("Legend label"),
  formula: z
    .string()
    .describe("Arithmetic expression over item keys, e.g. (pbt + finance_costs) / revenue * 100"),
  unit: z.string().describe("Unit for display, e.g. 'INR cr', '%', 'USD/bbl'"),
});

export const driverSchema = z.object({
  key: z.string().describe("Item key whose values the slider shocks by a percentage"),
  label: z.string(),
  min: z.number().describe("Minimum % change, e.g. -50"),
  max: z.number().describe("Maximum % change, e.g. 50"),
});

export const widgetTypes = [
  "kpi",
  "line",
  "bar",
  "stacked_bar",
  "area",
  "waterfall",
  "donut",
  "heatmap",
  "table",
  "scenario",
] as const;

export const widgetSpecSchema = z.object({
  type: z.enum(widgetTypes).describe(
    "kpi: headline cards (latest value + change). line/bar/area/stacked_bar: trends over periods. waterfall: bridge - first series is the starting total, the rest are signed steps (enter costs as negative formulas), end total is computed. donut: composition at one period. heatmap: series x periods colour grid (good for growth % or ratios). table: numeric table. scenario: what-if sliders - drivers are shocked by %, outputs (series) are recomputed; series formulas MUST be built from the driver keys so they react."
  ),
  title: z.string(),
  why: z.string().describe("One sentence: why a CFO should care, citing a number from the data"),
  periods: z.enum(["quarters", "years", "all"]).describe("Which period columns to show"),
  period: z
    .string()
    .describe("Single period label for waterfall/donut (e.g. 'Q4 FY26'); empty string otherwise"),
  series: z.array(seriesSchema).min(1),
  drivers: z.array(driverSchema).describe("Only for scenario widgets; otherwise empty array"),
});

export type WidgetSpec = z.infer<typeof widgetSpecSchema> & { id?: string };

export const profileSchema = z.object({
  company: z.string(),
  industry: z.string().describe("Specific industry guess, e.g. 'Upstream oil & gas E&P (India)'"),
  currency_units: z.string(),
  statements: z.array(z.string()).describe("Statement types detected, e.g. P&L, Balance sheet"),
  summary: z.string().describe("3-4 sentence plain-English read of performance"),
  highlights: z.array(z.string()).describe("4-6 notable findings with numbers (anomalies, trends, risks)"),
});

export type Profile = z.infer<typeof profileSchema>;
