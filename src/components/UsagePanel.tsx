"use client";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cost, type UsageEvent } from "@/lib/usage";

const RANGES = {
  "1h": { ms: 3600e3, bucket: 5 * 60e3, label: (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) },
  "24h": { ms: 24 * 3600e3, bucket: 3600e3, label: (d: Date) => d.toLocaleTimeString([], { hour: "2-digit" }) },
  "7d": { ms: 7 * 86400e3, bucket: 86400e3, label: (d: Date) => d.toLocaleDateString([], { weekday: "short", day: "numeric" }) },
  "30d": { ms: 30 * 86400e3, bucket: 86400e3, label: (d: Date) => d.toLocaleDateString([], { month: "short", day: "numeric" }) },
} as const;
type Range = keyof typeof RANGES;

const n = (v: number) => v.toLocaleString("en-IN");
const usd = (v: number) => `$${v < 0.01 && v > 0 ? v.toFixed(4) : v.toFixed(2)}`;
const AXIS = { stroke: "#64748b", fontSize: 11 };
const TIP = { contentStyle: { background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 } };

export function UsagePanel({ events, onClear, onClose }: { events: UsageEvent[]; onClear: () => void; onClose: () => void }) {
  const [range, setRange] = useState<Range>("24h");
  const now = Date.now();
  const r = RANGES[range];

  const inRange = useMemo(() => events.filter((e) => e.ts >= now - r.ms), [events, now, r.ms]);
  const sum = (xs: UsageEvent[], f: (e: UsageEvent) => number) => xs.reduce((a, e) => a + f(e), 0);
  const input = sum(inRange, (e) => e.input), output = sum(inRange, (e) => e.output);
  const questions = inRange.filter((e) => e.kind === "question").length;
  const costs = inRange.map(cost);
  const knownCost = costs.reduce<number>((a, c) => a + (c ?? 0), 0);
  const unknownCost = costs.some((c) => c == null);

  // Token timeline, bucketed for the selected range (aligned to local bucket boundaries).
  const timeline = useMemo(() => {
    const start = Math.floor((now - r.ms) / r.bucket) * r.bucket;
    const align = (t: number) => r.bucket >= 86400e3 ? new Date(new Date(t).toDateString()).getTime() : Math.floor(t / r.bucket) * r.bucket;
    const rows = new Map<number, { label: string; Input: number; Output: number }>();
    for (let t = align(start); t <= now; t += r.bucket) rows.set(align(t), { label: r.label(new Date(t)), Input: 0, Output: 0 });
    for (const e of inRange) { const row = rows.get(align(e.ts)); if (row) { row.Input += e.input; row.Output += e.output; } }
    return [...rows.values()];
  }, [inRange, now, r]);

  // Questions per day, last 7 days (independent of range).
  const perDay = useMemo(() => {
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i)); return d; });
    return days.map((d) => ({
      day: d.toLocaleDateString([], { weekday: "short", day: "numeric" }),
      Questions: events.filter((e) => e.kind === "question" && new Date(e.ts).toDateString() === d.toDateString()).length,
    }));
  }, [events]);

  const byModel = useMemo(() => {
    const m = new Map<string, { model: string; calls: number; input: number; output: number; cost: number | null }>();
    for (const e of inRange) {
      const k = `${e.provider} · ${e.model}`;
      const row = m.get(k) ?? { model: k, calls: 0, input: 0, output: 0, cost: 0 };
      const c = cost(e);
      row.calls++; row.input += e.input; row.output += e.output; row.cost = row.cost == null || c == null ? null : row.cost + c;
      m.set(k, row);
    }
    return [...m.values()].sort((a, b) => b.input + b.output - (a.input + a.output));
  }, [inRange]);

  const today = events.filter((e) => e.kind === "question" && new Date(e.ts).toDateString() === new Date().toDateString()).length;

  function exportCsv() {
    const rows = [["timestamp", "kind", "provider", "model", "input_tokens", "output_tokens", "est_cost_usd"],
      ...events.map((e) => [new Date(e.ts).toISOString(), e.kind, e.provider, e.model, e.input, e.output, cost(e)?.toFixed(6) ?? ""])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "token-usage.csv" }).click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-xs uppercase tracking-wide text-sky-400">Token usage</div>
          <h3 className="font-semibold">Consumption calculator</h3>
          <p className="text-xs text-slate-400">Every AI call from this browser: workbook analysis and chat questions. Costs are estimates from public list prices.</p>
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {(Object.keys(RANGES) as Range[]).map((k) => (
            <button key={k} onClick={() => setRange(k)} className={`px-2 py-0.5 rounded-full border ${range === k ? "border-sky-400 text-sky-300" : "border-slate-700 text-slate-400"}`}>Last {k}</button>
          ))}
          <button className="btn-ghost" onClick={exportCsv} disabled={!events.length}>Export CSV</button>
          <button className="btn-ghost" onClick={() => confirm("Clear all usage history?") && onClear()}>Clear</button>
          <button className="btn-ghost" onClick={onClose}>✕</button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
        <Tile k="Input tokens" v={n(input)} />
        <Tile k="Output tokens" v={n(output)} />
        <Tile k="Total tokens" v={n(input + output)} />
        <Tile k="Questions asked" v={n(questions)} sub={`${today} today`} />
        <Tile k="Avg tokens / question" v={questions ? n(Math.round(sum(inRange.filter((e) => e.kind === "question"), (e) => e.input + e.output) / questions)) : "–"} />
        <Tile k="Est. cost" v={usd(knownCost)} sub={unknownCost ? "+ HF usage (priced by provider)" : undefined} />
      </div>

      {!events.length ? <p className="text-sm text-slate-400">No usage yet. Upload a workbook or ask a question, then come back here.</p> : (
        <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
          <div className="h-60">
            <div className="text-xs text-slate-400 mb-1">Input vs output tokens · last {range}</div>
            <ResponsiveContainer>
              <BarChart data={timeline}>
                <CartesianGrid stroke="#1e293b" vertical={false} />
                <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" />
                <YAxis {...AXIS} width={55} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                <Tooltip {...TIP} formatter={(v) => n(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Input" stackId="t" fill="#38bdf8" />
                <Bar dataKey="Output" stackId="t" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="h-60">
            <div className="text-xs text-slate-400 mb-1">Questions asked per day · last 7 days</div>
            <ResponsiveContainer>
              <BarChart data={perDay}>
                <CartesianGrid stroke="#1e293b" vertical={false} />
                <XAxis dataKey="day" {...AXIS} />
                <YAxis {...AXIS} width={30} allowDecimals={false} />
                <Tooltip {...TIP} />
                <Bar dataKey="Questions" fill="#34d399" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {byModel.length > 0 && (
        <table className="text-xs w-full">
          <thead><tr className="text-slate-400"><th className="text-left p-1 font-normal">Model</th><th className="text-right p-1 font-normal">Calls</th><th className="text-right p-1 font-normal">Input</th><th className="text-right p-1 font-normal">Output</th><th className="text-right p-1 font-normal">Est. cost</th></tr></thead>
          <tbody>{byModel.map((m) => (
            <tr key={m.model} className="border-t border-slate-800">
              <td className="p-1">{m.model}</td><td className="p-1 text-right">{m.calls}</td>
              <td className="p-1 text-right tabular-nums">{n(m.input)}</td><td className="p-1 text-right tabular-nums">{n(m.output)}</td>
              <td className="p-1 text-right tabular-nums">{m.cost == null ? "provider-priced" : usd(m.cost)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}

const Tile = ({ k, v, sub }: { k: string; v: string; sub?: string }) => (
  <div className="rounded-lg bg-slate-800/60 p-3">
    <div className="text-xs text-slate-400">{k}</div>
    <div className="text-lg font-semibold tabular-nums">{v}</div>
    {sub && <div className="text-xs text-slate-500">{sub}</div>}
  </div>
);
