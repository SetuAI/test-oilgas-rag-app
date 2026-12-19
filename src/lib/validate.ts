import { safeEvaluate, selectPeriods } from "./formula";
import type { WidgetSpec, Workbook } from "./types";

/** Returns an error string if the widget cannot be computed on this workbook. */
export function checkWidget(wb: Workbook, spec: WidgetSpec): string | null {
  const periods = selectPeriods(wb, spec.periods);
  for (const s of spec.series) {
    const r = safeEvaluate(wb, s.formula, periods);
    if (r.error) return `${s.name}: ${r.error}`;
    if (Object.values(r.values!).every((v) => v == null)) return `${s.name}: no data in selected periods`;
  }
  const keys = new Set(wb.items.map((i) => i.key));
  for (const d of spec.drivers ?? []) if (!keys.has(d.key)) return `driver '${d.key}' is not an item key`;
  if (spec.type === "scenario" && !(spec.drivers ?? []).length) return "scenario needs at least one driver";
  if ((spec.type === "waterfall" || spec.type === "donut") && spec.period && !wb.periods.includes(spec.period))
    return `period '${spec.period}' not found`;
  return null;
}
