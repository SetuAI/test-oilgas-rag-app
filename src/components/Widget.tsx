"use client";
import { useMemo, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { safeEvaluate, selectPeriods, type Shocks } from "@/lib/formula";
import type { WidgetSpec, Workbook } from "@/lib/types";

const COLORS = ["#38bdf8", "#f59e0b", "#34d399", "#f472b6", "#a78bfa", "#fb7185", "#facc15", "#2dd4bf"];
const AXIS = { stroke: "#64748b", fontSize: 11 };
const TIP = { contentStyle: { background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 } };

export const fmt = (v: number | null | undefined, unit = "") => {
  if (v == null || !Number.isFinite(v)) return "–";
  const pct = unit.includes("%");
  const n = Math.abs(v) >= 1000 ? v.toLocaleString("en-IN", { maximumFractionDigits: 0 }) : v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return pct ? `${n}%` : unit ? `${n} ${unit}` : n;
};

function useSeries(wb: Workbook, spec: WidgetSpec, periods: string[], shocks: Shocks = {}) {
  return useMemo(
    () => spec.series.map((s) => ({ ...s, ...safeEvaluate(wb, s.formula, periods, shocks) })),
    [wb, spec, periods, shocks]
  );
}

export function Widget({ wb, spec, onPin, onRemove }: {
  wb: Workbook; spec: WidgetSpec; onPin?: () => void; onRemove?: () => void;
}) {
  const [range, setRange] = useState(spec.periods);
  const periods = useMemo(() => selectPeriods(wb, range), [wb, range]);
  const singlePeriodType = spec.type === "waterfall" || spec.type === "donut" || spec.type === "scenario";
  const [period, setPeriod] = useState(
    spec.period && wb.periods.includes(spec.period) ? spec.period : periods[periods.length - 1]
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-sky-400">{spec.type.replace("_", " ")}</div>
          <h3 className="font-semibold text-slate-100">{spec.title}</h3>
          <p className="text-xs text-slate-400 mt-0.5">{spec.why}</p>
        </div>
        <div className="flex gap-1 shrink-0">
          {onPin && <button onClick={onPin} className="btn-primary">Pin</button>}
          {onRemove && <button onClick={onRemove} className="btn-ghost" title="Remove">✕</button>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {!singlePeriodType && (["quarters", "years", "all"] as const).map((r) => (
          <button key={r} onClick={() => setRange(r)}
            className={`px-2 py-0.5 rounded-full border ${range === r ? "border-sky-400 text-sky-300" : "border-slate-700 text-slate-400"}`}>
            {r}
          </button>
        ))}
        {singlePeriodType && (
          <select value={period} onChange={(e) => setPeriod(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5">
            {wb.periods.map((p) => <option key={p}>{p}</option>)}
          </select>
        )}
      </div>

      <Body wb={wb} spec={spec} periods={periods} period={period} />
    </div>
  );
}

function Body({ wb, spec, periods, period }: { wb: Workbook; spec: WidgetSpec; periods: string[]; period: string }) {
  switch (spec.type) {
    case "kpi": return <Kpi wb={wb} spec={spec} periods={periods} />;
    case "waterfall": return <Waterfall wb={wb} spec={spec} period={period} />;
    case "donut": return <Donut wb={wb} spec={spec} period={period} />;
    case "heatmap": return <Heatmap wb={wb} spec={spec} periods={periods} />;
    case "table": return <Table wb={wb} spec={spec} periods={periods} />;
    case "scenario": return <Scenario wb={wb} spec={spec} period={period} />;
    default: return <Trend wb={wb} spec={spec} periods={periods} />;
  }
}

function Errors({ series }: { series: { name: string; error: string | null }[] }) {
  const errs = series.filter((s) => s.error);
  return errs.length ? <div className="text-xs text-rose-400">{errs.map((e) => `${e.name}: ${e.error}`).join("; ")}</div> : null;
}

function Trend({ wb, spec, periods }: { wb: Workbook; spec: WidgetSpec; periods: string[] }) {
  const series = useSeries(wb, spec, periods);
  const data = periods.map((p) => Object.fromEntries([["period", p], ...series.map((s) => [s.name, s.values?.[p] ?? null])]));
  const unit = series[0]?.unit ?? "";
  const common = (
    <>
      <CartesianGrid stroke="#1e293b" vertical={false} />
      <XAxis dataKey="period" {...AXIS} />
      <YAxis {...AXIS} width={60} tickFormatter={(v) => fmt(v)} />
      <Tooltip {...TIP} formatter={(v) => fmt(v as number, unit)} />
      <Legend wrapperStyle={{ fontSize: 11 }} />
    </>
  );
  return (
    <>
      <Errors series={series} />
      <div className="h-64">
        <ResponsiveContainer>
          {spec.type === "line" ? (
            <LineChart data={data}>{common}{series.map((s, i) => <Line key={s.name} dataKey={s.name} stroke={COLORS[i % 8]} strokeWidth={2} dot={{ r: 3 }} />)}</LineChart>
          ) : spec.type === "area" ? (
            <AreaChart data={data}>{common}{series.map((s, i) => <Area key={s.name} dataKey={s.name} stroke={COLORS[i % 8]} fill={COLORS[i % 8]} fillOpacity={0.15} stackId="a" />)}</AreaChart>
          ) : (
            <BarChart data={data}>{common}{series.map((s, i) => <Bar key={s.name} dataKey={s.name} fill={COLORS[i % 8]} radius={[3, 3, 0, 0]} stackId={spec.type === "stacked_bar" ? "a" : undefined} />)}</BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </>
  );
}

function Kpi({ wb, spec, periods }: { wb: Workbook; spec: WidgetSpec; periods: string[] }) {
  const series = useSeries(wb, spec, periods);
  return (
    <div className="grid grid-cols-2 gap-2">
      {series.map((s, i) => {
        const vals = periods.map((p) => s.values?.[p]).filter((v): v is number => v != null);
        const last = vals.at(-1), prev = vals.at(-2);
        const chg = last != null && prev ? ((last - prev) / Math.abs(prev)) * 100 : null;
        return (
          <div key={i} className="rounded-lg bg-slate-800/60 p-3">
            <div className="text-xs text-slate-400">{s.name}</div>
            <div className="text-xl font-semibold">{fmt(last, s.unit)}</div>
            {chg != null && <div className={`text-xs ${chg >= 0 ? "text-emerald-400" : "text-rose-400"}`}>{chg >= 0 ? "▲" : "▼"} {Math.abs(chg).toFixed(1)}% vs prior</div>}
            <Errors series={[s]} />
          </div>
        );
      })}
    </div>
  );
}

function Waterfall({ wb, spec, period }: { wb: Workbook; spec: WidgetSpec; period: string }) {
  const series = useSeries(wb, spec, [period]);
  let run = 0;
  const data = series.map((s, i) => {
    const v = s.values?.[period] ?? 0;
    if (i === 0) { run = v; return { name: s.name, base: 0, val: v, raw: v, kind: "total" }; }
    const base = v >= 0 ? run : run + v;
    run += v;
    return { name: s.name, base, val: Math.abs(v), raw: v, kind: v >= 0 ? "up" : "down" };
  });
  data.push({ name: "End", base: 0, val: run, raw: run, kind: "total" });
  const unit = series[0]?.unit ?? "";
  return (
    <>
      <Errors series={series} />
      <div className="h-64">
        <ResponsiveContainer>
          <BarChart data={data}>
            <CartesianGrid stroke="#1e293b" vertical={false} />
            <XAxis dataKey="name" {...AXIS} interval={0} angle={-15} textAnchor="end" height={50} />
            <YAxis {...AXIS} width={60} tickFormatter={(v) => fmt(v)} />
            <Tooltip {...TIP} formatter={(_v, _n, item) => fmt((item.payload as { raw: number }).raw, unit)} />
            <Bar dataKey="base" stackId="w" fill="transparent" legendType="none" isAnimationActive={false} />
            <Bar dataKey="val" stackId="w" radius={[3, 3, 0, 0]}>
              {data.map((d, i) => <Cell key={i} fill={d.kind === "total" ? "#38bdf8" : d.kind === "up" ? "#34d399" : "#fb7185"} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function Donut({ wb, spec, period }: { wb: Workbook; spec: WidgetSpec; period: string }) {
  const series = useSeries(wb, spec, [period]);
  const data = series.map((s) => ({ name: s.name, value: Math.abs(s.values?.[period] ?? 0) }));
  const total = data.reduce((a, b) => a + b.value, 0);
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2}
            label={({ percent }) => `${((percent ?? 0) * 100).toFixed(0)}%`}>
            {data.map((_, i) => <Cell key={i} fill={COLORS[i % 8]} />)}
          </Pie>
          <Tooltip {...TIP} formatter={(v) => `${fmt(v as number, series[0]?.unit)} (${((Number(v) / total) * 100).toFixed(1)}%)`} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function Heatmap({ wb, spec, periods }: { wb: Workbook; spec: WidgetSpec; periods: string[] }) {
  const series = useSeries(wb, spec, periods);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs w-full">
        <thead><tr><th className="text-left p-1 text-slate-400">Metric</th>{periods.map((p) => <th key={p} className="p-1 text-slate-400 font-normal">{p}</th>)}</tr></thead>
        <tbody>
          {series.map((s) => {
            const vals = periods.map((p) => s.values?.[p]).filter((v): v is number => v != null);
            const lo = Math.min(...vals), hi = Math.max(...vals);
            return (
              <tr key={s.name}>
                <td className="p-1 pr-2 whitespace-nowrap text-slate-300">{s.name}</td>
                {periods.map((p) => {
                  const v = s.values?.[p];
                  const t = v == null || hi === lo ? 0.5 : (v - lo) / (hi - lo);
                  const bg = v == null ? "transparent" : `hsla(${t * 140}, 70%, 40%, ${0.25 + 0.6 * Math.abs(t - 0.5) * 2})`;
                  return <td key={p} className="p-1 text-center rounded" style={{ background: bg }}>{fmt(v, s.unit)}</td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Table({ wb, spec, periods }: { wb: Workbook; spec: WidgetSpec; periods: string[] }) {
  const series = useSeries(wb, spec, periods);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs w-full">
        <thead><tr><th className="text-left p-1 text-slate-400">Metric</th>{periods.map((p) => <th key={p} className="p-1 text-right text-slate-400 font-normal">{p}</th>)}</tr></thead>
        <tbody>{series.map((s) => (
          <tr key={s.name} className="border-t border-slate-800">
            <td className="p-1 text-slate-300">{s.name}</td>
            {periods.map((p) => <td key={p} className="p-1 text-right tabular-nums">{fmt(s.values?.[p], s.unit)}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Scenario({ wb, spec, period }: { wb: Workbook; spec: WidgetSpec; period: string }) {
  const [shocks, setShocks] = useState<Shocks>({});
  const base = useSeries(wb, spec, [period]);
  const scen = useSeries(wb, spec, [period], shocks);
  const data = spec.series.map((s, i) => ({
    name: s.name, Baseline: base[i].values?.[period] ?? null, Scenario: scen[i].values?.[period] ?? null, unit: s.unit,
  }));
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2">
        {spec.drivers.map((d) => {
          const item = wb.items.find((i) => i.key === d.key);
          const baseVal = item?.values[period];
          const pct = shocks[d.key] ?? 0;
          return (
            <label key={d.key} className="text-xs grid grid-cols-[1fr_auto] gap-x-2 items-center">
              <span className="text-slate-300">{d.label} <span className="text-slate-500">({fmt(baseVal)} → {fmt(baseVal == null ? null : baseVal * (1 + pct / 100))})</span></span>
              <span className={`tabular-nums ${pct > 0 ? "text-emerald-400" : pct < 0 ? "text-rose-400" : "text-slate-400"}`}>{pct > 0 ? "+" : ""}{pct}%</span>
              <input type="range" min={d.min} max={d.max} step={1} value={pct} className="col-span-2 accent-sky-400"
                onChange={(e) => setShocks((s) => ({ ...s, [d.key]: Number(e.target.value) }))} />
            </label>
          );
        })}
        <button className="btn-ghost self-start text-xs" onClick={() => setShocks({})}>Reset</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {data.map((d) => {
          const delta = d.Baseline != null && d.Scenario != null ? d.Scenario - d.Baseline : null;
          return (
            <div key={d.name} className="rounded-lg bg-slate-800/60 p-2">
              <div className="text-xs text-slate-400">{d.name}</div>
              <div className="font-semibold">{fmt(d.Scenario, d.unit)}</div>
              <div className="text-xs text-slate-500">base {fmt(d.Baseline, d.unit)}{delta != null && Math.abs(delta) > 1e-9 && <span className={delta > 0 ? " text-emerald-400" : " text-rose-400"}> ({delta > 0 ? "+" : ""}{fmt(delta)})</span>}</div>
            </div>
          );
        })}
      </div>
      <Errors series={scen} />
    </div>
  );
}
