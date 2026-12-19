"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, getToolName } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdownLite from "@/components/Markdown";
import { Widget } from "@/components/Widget";
import { ModelSettings } from "@/components/ModelSettings";
import { UsagePanel } from "@/components/UsagePanel";
import { clearUsage, loadUsage, recordUsage, type UsageEvent } from "@/lib/usage";
import type { LlmConfig } from "@/lib/ai-models";
import { parseWorkbook } from "@/lib/parse";
import { safeEvaluate } from "@/lib/formula";
import type { Chunk, Profile, WidgetSpec, Workbook } from "@/lib/types";

type Stage = "idle" | "parsing" | "needs-model" | "learning" | "ready" | "error";

export default function Home() {
  const [wb, setWb] = useState<Workbook | null>(null);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [suggestions, setSuggestions] = useState<WidgetSpec[]>([]);
  const [board, setBoard] = useState<WidgetSpec[]>([]);
  const [stage, setStage] = useState<Stage>("idle");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"dashboard" | "suggestions" | "data" | "formula">("suggestions");

  const [llm, setLlm] = useState<LlmConfig | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [usage, setUsage] = useState<UsageEvent[]>([]);
  const [showUsage, setShowUsage] = useState(false);
  useEffect(() => {
    try { const s = localStorage.getItem("llm"); if (s) setLlm(JSON.parse(s)); } catch {}
    setUsage(loadUsage());
  }, []);
  const logUsage = (kind: UsageEvent["kind"], u?: { input: number; output: number }) => {
    const c = ctx.current.llm;
    if (!u || !c) return;
    setUsage(recordUsage({ ts: Date.now(), kind, provider: c.provider === "openai" ? "OpenAI" : "Hugging Face", model: c.model, input: u.input, output: u.output }));
  };

  const ctx = useRef<{ wb: Workbook | null; chunks: Chunk[]; profile: Profile | null; llm: LlmConfig | null }>({ wb: null, chunks: [], profile: null, llm: null });
  ctx.current = { wb, chunks, profile, llm };

  const transport = useMemo(() => new DefaultChatTransport({
    api: "/api/chat",
    body: () => ({ workbook: ctx.current.wb, chunks: ctx.current.chunks, profile: ctx.current.profile, llm: ctx.current.llm }),
  }), []);
  const { messages, sendMessage, status, setMessages, error: chatError } = useChat({
    transport,
    onFinish: ({ message }) => logUsage("question", (message.metadata as { usage?: { input: number; output: number } } | undefined)?.usage),
  });

  async function onFile(file: File) {
    setErr(""); setStage("parsing"); setSuggestions([]); setBoard([]); setProfile(null); setChunks([]); setMessages([]);
    try {
      const parsed = parseWorkbook(await file.arrayBuffer(), file.name);
      if (!parsed.items.length) throw new Error("Couldn't find any numeric line items. Expect sheets with a header row of periods and rows of line items.");
      setWb(parsed); setTab("suggestions");
      if (ctx.current.llm) await learn(parsed, ctx.current.llm);
      else { setStage("needs-model"); setShowSettings(true); }
    } catch (e) { setErr((e as Error).message); setStage("error"); }
  }

  async function learn(parsed: Workbook, cfg: LlmConfig) {
    setErr(""); setStage("learning"); setProfile(null); setSuggestions([]);
    try {
      const res = await fetch("/api/ingest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workbook: parsed, llm: cfg }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `Ingest failed (${res.status})`);
      setProfile(json.profile); setSuggestions(json.suggestions); setChunks(json.chunks);
      if (json.warning) setErr(json.warning);
      logUsage("analysis", json.usage);
      setStage("ready");
    } catch (e) { setErr((e as Error).message); setStage("error"); }
  }

  function saveModel(cfg: LlmConfig | null) {
    setLlm(cfg); ctx.current.llm = cfg; setShowSettings(false);
    if (cfg) localStorage.setItem("llm", JSON.stringify(cfg)); else localStorage.removeItem("llm");
    if (cfg && wb && !profile) learn(wb, cfg);
  }

  const pin = (s: WidgetSpec) => { setBoard((b) => b.some((x) => x.id === s.id) ? b : [...b, s]); };
  const busy = status === "submitted" || status === "streaming";

  return (
    <main className="mx-auto w-full max-w-[1500px] p-4 lg:p-6 grid gap-4 lg:grid-cols-[1fr_420px]">
      <section className="flex flex-col gap-4 min-w-0">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Financial RAG Agent <span className="text-sky-400">· CFO workspace</span></h1>
            <p className="text-sm text-slate-400">Upload any financial statement workbook. The agent learns it, suggests analyses, and builds interactive widgets.</p>
          </div>
          <div className="flex items-center gap-2">
          <button onClick={() => setShowUsage((v) => !v)} className="btn-ghost !py-2 !text-sm" title="Token usage">
            Usage · {(usage.reduce((a, e) => a + e.input + e.output, 0) / 1000).toFixed(1)}k tok
          </button>
          <button onClick={() => setShowSettings(true)} className="btn-ghost !py-2 !text-sm flex items-center gap-2" title="Model settings">
            <span className={`h-2 w-2 rounded-full ${llm ? "bg-emerald-400" : "bg-amber-400"}`} />
            {llm ? `${llm.provider === "openai" ? "OpenAI" : "HF"} · ${llm.model.split("/").pop()}` : "Connect model"}
          </button>
          <label className="btn-primary cursor-pointer !px-4 !py-2 !text-sm">
            {wb ? "Upload another .xlsx" : "Upload .xlsx"}
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
          </label>
          </div>
        </header>

        {showUsage && <UsagePanel events={usage} onClear={() => { clearUsage(); setUsage([]); }} onClose={() => setShowUsage(false)} />}
        {showSettings && <ModelSettings initial={llm} onSave={saveModel} onClose={() => setShowSettings(false)} />}
        {!llm && !wb && (
          <div className="rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200 flex items-center justify-between gap-3">
            <span>Connect a model first: bring your own OpenAI API key, or a Hugging Face token to use Qwen models.</span>
            <button className="btn-primary" onClick={() => setShowSettings(true)}>Connect model</button>
          </div>
        )}
        {!wb && stage !== "parsing" && <Dropzone onFile={onFile} />}
        {err && <div className="rounded-lg border border-rose-800 bg-rose-950/40 p-3 text-sm text-rose-300">{err}</div>}

        {wb && (
          <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-xs uppercase tracking-wide text-sky-400">What the agent learned</div>
              {profile ? (
                <>
                  <h2 className="text-lg font-semibold">{profile.company} <span className="text-sm font-normal text-slate-400">· {profile.industry}</span></h2>
                  <p className="text-sm text-slate-300 mt-1">{profile.summary}</p>
                  <ul className="mt-2 grid gap-1 text-sm list-disc pl-5 text-slate-300">{profile.highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>
                </>
              ) : stage === "needs-model" ? (
                <div className="text-sm text-slate-300 flex items-center gap-3">Workbook parsed. Connect a model to let the agent learn it. <button className="btn-primary" onClick={() => setShowSettings(true)}>Connect model</button></div>
              ) : stage === "ready" || stage === "error" ? (
                <div className="text-sm text-slate-400 flex items-center gap-3">AI profile unavailable — data, formula lab and charts still work.
                  {llm && <button className="btn-ghost" onClick={() => learn(wb, llm)}>Retry analysis</button>}</div>
              )
                : <Pulse text={stage === "learning" ? "Reading statements, embedding line items, profiling the business…" : "Parsing…"} />}
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-sm grid gap-1 content-start">
              <Stat k="File" v={wb.fileName} />
              <Stat k="Sheets" v={String(new Set(wb.items.map((i) => i.sheet)).size)} />
              <Stat k="Line items" v={String(wb.items.length)} />
              <Stat k="Periods" v={`${wb.periods.length} (${wb.periods[0]} → ${wb.periods.at(-1)})`} />
              <Stat k="RAG chunks" v={chunks.length ? `${chunks.length}${chunks[0]?.emb ? " embedded" : " (lexical)"}` : "…"} />
              {profile && <Stat k="Units" v={profile.currency_units} />}
              {profile && <Stat k="Statements" v={profile.statements.join(", ")} />}
            </div>
          </div>
        )}

        {wb && (
          <>
            <nav className="flex gap-1 border-b border-slate-800 text-sm">
              {([["suggestions", `Suggested (${suggestions.length})`], ["dashboard", `Dashboard (${board.length})`], ["formula", "Formula lab"], ["data", "Data"]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 -mb-px border-b-2 ${tab === k ? "border-sky-400 text-sky-300" : "border-transparent text-slate-400 hover:text-slate-200"}`}>{l}</button>
              ))}
            </nav>
            {tab === "suggestions" && (stage === "learning" ? <Pulse text="Agent is designing widgets for this company…" /> :
              <div className="grid gap-4 xl:grid-cols-2">{suggestions.map((s) => <Widget key={s.id} wb={wb} spec={s} onPin={() => pin(s)} />)}</div>)}
            {tab === "dashboard" && (board.length ? (
              <div className="grid gap-4 xl:grid-cols-2">{board.map((s) => <Widget key={s.id} wb={wb} spec={s} onRemove={() => setBoard((b) => b.filter((x) => x.id !== s.id))} />)}</div>
            ) : <p className="text-sm text-slate-400">Pin suggested widgets or ones the agent builds in chat to assemble the CFO dashboard.</p>)}
            {tab === "formula" && <FormulaLab wb={wb} onPin={pin} />}
            {tab === "data" && <DataTable wb={wb} />}
          </>
        )}
      </section>

      <aside className="lg:sticky lg:top-4 h-[calc(100vh-2rem)] flex flex-col rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="p-3 border-b border-slate-800">
          <div className="font-semibold">Ask the analyst agent</div>
          <div className="text-xs text-slate-400">Retrieves from your workbook, computes exact figures, builds charts.</div>
        </div>
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 text-sm">
          {messages.length === 0 && wb && stage === "ready" && (
            <div className="grid gap-2">
              {["Why did PAT margin fall in the latest quarter while EBITDA margin held up?", "Build a scenario: how does a 20% drop in crude price flow into EBITDA and PAT?", "Walk me from revenue to free cash flow for the latest full year.", "What are the biggest risks a CFO should flag to the board?"].map((q) => (
                <button key={q} onClick={() => sendMessage({ text: q })} className="text-left rounded-lg border border-slate-700 p-2 text-slate-300 hover:border-sky-500">{q}</button>
              ))}
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={m.role === "user" ? "self-end max-w-[85%] rounded-lg bg-sky-500/15 border border-sky-800 px-3 py-2" : "flex flex-col gap-2"}>
              {m.parts.map((p, i) => {
                if (p.type === "text") return <ReactMarkdownLite key={i} text={p.text} />;
                if (isToolUIPart(p)) {
                  const name = getToolName(p);
                  const out = p.state === "output-available" ? (p.output as { ok?: boolean; spec?: WidgetSpec; error?: string }) : null;
                  if (name === "build_widget" && out?.ok && out.spec && wb)
                    return <Widget key={i} wb={wb} spec={out.spec} onPin={() => pin(out.spec!)} />;
                  return (
                    <div key={i} className="text-xs text-slate-500 flex items-center gap-1">
                      <span className={p.state === "output-available" ? "text-emerald-400" : "text-amber-400"}>●</span>
                      {name.replace("_", " ")}{"input" in p && p.input ? `: ${JSON.stringify(p.input).slice(0, 90)}` : ""}
                      {out?.error && <span className="text-rose-400"> — {out.error}</span>}
                    </div>
                  );
                }
                return null;
              })}
            </div>
          ))}
          {busy && <Pulse text="Thinking…" />}
          {chatError && <div className="text-xs text-rose-400">Agent error: {chatError.message}</div>}
        </div>
        <ChatInput disabled={!wb || !llm || stage !== "ready" || busy} onSend={(t) => sendMessage({ text: t })} />
      </aside>
    </main>
  );
}

function ChatInput({ disabled, onSend }: { disabled: boolean; onSend: (t: string) => void }) {
  const [v, setV] = useState("");
  return (
    <form className="p-3 border-t border-slate-800 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onSend(v); setV(""); } }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={disabled ? "Upload a workbook to start" : "Ask about the financials…"}
        className="flex-1 rounded-md bg-slate-800 border border-slate-700 px-3 py-2 text-sm outline-none focus:border-sky-500" />
      <button disabled={disabled || !v.trim()} className="btn-primary !px-3">Send</button>
    </form>
  );
}

function Dropzone({ onFile }: { onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
      className={`rounded-xl border-2 border-dashed p-12 text-center ${over ? "border-sky-400 bg-sky-500/5" : "border-slate-700"}`}>
      <div className="text-lg font-medium">Drop a financial statements workbook here</div>
      <p className="text-sm text-slate-400 mt-1">P&amp;L, balance sheet, cash flow, segment or operating data — any layout with line items as rows and periods as columns.</p>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs text-slate-400 max-w-3xl mx-auto">
        {["1 · Parse every sheet into line items", "2 · Embed rows & notes for RAG", "3 · Profile the business & suggest widgets", "4 · Chat: agent computes, cites, charts"].map((s) => <div key={s} className="rounded-lg border border-slate-800 p-2">{s}</div>)}
      </div>
    </div>
  );
}

function FormulaLab({ wb, onPin }: { wb: Workbook; onPin: (s: WidgetSpec) => void }) {
  const [f, setF] = useState(wb.items.slice(0, 2).map((i) => i.key).join(" + "));
  const [q, setQ] = useState("");
  const r = safeEvaluate(wb, f);
  const spec: WidgetSpec = { id: `f${f}`, type: "line", title: f, why: "Custom formula from the Formula lab.", periods: "all", period: "", series: [{ name: "Result", formula: f, unit: "" }], drivers: [] };
  const matches = wb.items.filter((i) => !q || `${i.key} ${i.label}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_300px]">
      <div className="grid gap-3 content-start">
        <input value={f} onChange={(e) => setF(e.target.value)} className="rounded-md bg-slate-800 border border-slate-700 px-3 py-2 font-mono text-sm" />
        {r.error ? <div className="text-sm text-rose-400">{r.error}</div> : <Widget wb={wb} spec={spec} onPin={() => onPin({ ...spec, id: `f${Date.now()}` })} />}
      </div>
      <div className="rounded-xl border border-slate-800 p-2 text-xs max-h-[460px] overflow-y-auto">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search items…" className="w-full mb-2 rounded bg-slate-800 border border-slate-700 px-2 py-1" />
        {matches.map((i) => (
          <button key={i.key} onClick={() => setF((x) => `${x} ${i.key}`)} className="block w-full text-left px-1 py-0.5 hover:bg-slate-800 rounded">
            <span className="font-mono text-sky-300">{i.key}</span> <span className="text-slate-500">{i.sheet}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DataTable({ wb }: { wb: Workbook }) {
  const sheets = [...new Set(wb.items.map((i) => i.sheet))];
  const [s, setS] = useState(sheets[0]);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1">{sheets.map((x) => <button key={x} onClick={() => setS(x)} className={`px-2 py-0.5 rounded-full border text-xs ${s === x ? "border-sky-400 text-sky-300" : "border-slate-700 text-slate-400"}`}>{x}</button>)}</div>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="text-xs w-full">
          <thead className="bg-slate-900"><tr><th className="text-left p-2">Line item</th><th className="text-left p-2">key</th>{wb.periods.map((p) => <th key={p} className="p-2 text-right font-normal text-slate-400">{p}</th>)}</tr></thead>
          <tbody>{wb.items.filter((i) => i.sheet === s).map((i) => (
            <tr key={i.key} className="border-t border-slate-800">
              <td className="p-2 whitespace-nowrap">{i.label}</td><td className="p-2 font-mono text-sky-300/80">{i.key}</td>
              {wb.periods.map((p) => <td key={p} className="p-2 text-right tabular-nums">{i.values[p] == null ? "" : i.values[p]!.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

const Stat = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-2"><span className="text-slate-400">{k}</span><span className="text-right truncate">{v}</span></div>
);
const Pulse = ({ text }: { text: string }) => <div className="text-sm text-slate-400 animate-pulse">{text}</div>;
