"use client";
import { useState } from "react";
import { OPENAI_MODELS, QWEN_MODELS, type LlmConfig } from "@/lib/ai-models";

export function ModelSettings({ initial, onSave, onClose }: {
  initial: LlmConfig | null; onSave: (c: LlmConfig | null) => void; onClose: () => void;
}) {
  const [provider, setProvider] = useState<LlmConfig["provider"]>(initial?.provider ?? "openai");
  const [apiKey, setApiKey] = useState(initial?.apiKey ?? "");
  const [model, setModel] = useState(initial?.model ?? OPENAI_MODELS[0]);
  const models = provider === "openai" ? OPENAI_MODELS : QWEN_MODELS;

  const pick = (p: LlmConfig["provider"]) => {
    setProvider(p);
    setModel(p === "openai" ? OPENAI_MODELS[0] : QWEN_MODELS[0]);
    if (p !== initial?.provider) setApiKey("");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 grid gap-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-semibold">Connect a model</h2>
          <p className="text-xs text-slate-400">Your key stays in this browser (localStorage) and is sent only with your own requests. It is never stored on the server.</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([["openai", "OpenAI", "Your OpenAI API key"], ["huggingface", "Hugging Face · Qwen", "Your HF access token"]] as const).map(([k, l, d]) => (
            <button key={k} onClick={() => pick(k)}
              className={`rounded-lg border p-3 text-left ${provider === k ? "border-sky-400 bg-sky-500/10" : "border-slate-700"}`}>
              <div className="font-medium text-sm">{l}</div><div className="text-xs text-slate-400">{d}</div>
            </button>
          ))}
        </div>

        <label className="grid gap-1 text-sm">
          <span className="text-slate-300">{provider === "openai" ? "OpenAI API key" : "Hugging Face token"}</span>
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value.trim())} autoComplete="off"
            placeholder={provider === "openai" ? "sk-..." : "hf_..."}
            className="rounded-md bg-slate-800 border border-slate-700 px-3 py-2 font-mono text-xs outline-none focus:border-sky-500" />
          <span className="text-xs text-slate-500">
            {provider === "openai"
              ? <>Create one at <a className="text-sky-400 underline" href="https://platform.openai.com/api-keys" target="_blank">platform.openai.com/api-keys</a></>
              : <>Free token at <a className="text-sky-400 underline" href="https://huggingface.co/settings/tokens" target="_blank">huggingface.co/settings/tokens</a> (enable “Make calls to Inference Providers”)</>}
          </span>
        </label>

        <label className="grid gap-1 text-sm">
          <span className="text-slate-300">Model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="rounded-md bg-slate-800 border border-slate-700 px-3 py-2 text-sm">
            {models.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>

        <div className="flex justify-between gap-2">
          {initial ? <button className="btn-ghost" onClick={() => onSave(null)}>Disconnect</button> : <span />}
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-primary !px-4" disabled={apiKey.length < 10} onClick={() => onSave({ provider, apiKey, model })}>Save &amp; connect</button>
          </div>
        </div>
      </div>
    </div>
  );
}
