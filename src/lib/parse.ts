// Generic financial-statement workbook parser. Works on any layout where each
// sheet has a header row of period labels and rows of "line item | numbers".
import * as XLSX from "xlsx";
import type { Chunk, Item, Workbook } from "./types";

const slug = (s: string) =>
  s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "item";

const isNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const toNum = (v: unknown): number | null => {
  if (isNum(v)) return v as number;
  if (typeof v === "string") {
    const s = v.replace(/[,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
    if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  }
  return null;
};

export function parseWorkbook(data: ArrayBuffer, fileName: string): Workbook {
  const wb = XLSX.read(data, { type: "array" });
  const periods: string[] = [];
  const items: Item[] = [];
  const notes: Workbook["notes"] = [];
  const used = new Set<string>();

  for (const sheetName of wb.SheetNames) {
    const rows: unknown[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: true, defval: null });

    // Header row: a row whose cells (after col 0) are mostly text, followed by numeric rows in those columns.
    let headerIdx = -1;
    let cols: { idx: number; label: string }[] = [];
    for (let r = 0; r < Math.min(rows.length, 25); r++) {
      const row = rows[r] ?? [];
      const cand = row
        .map((c, idx) => ({ idx, label: c == null ? "" : String(c).trim() }))
        .filter((c) => c.idx > 0 && c.label && toNum(c.label) === null);
      if (cand.length < 2) continue;
      const numericBelow = rows.slice(r + 1, r + 8).some((rr) => cand.filter((c) => isNum(rr?.[c.idx])).length >= 2);
      if (numericBelow) { headerIdx = r; cols = cand; break; }
    }

    if (headerIdx < 0) {
      const text = rows.map((r) => r.filter((c) => c != null).join(" ")).filter(Boolean).join("\n");
      if (text) notes.push({ sheet: sheetName, text });
      continue;
    }

    // Title / description rows above the header become notes for RAG.
    const pre = rows.slice(0, headerIdx).map((r) => r.filter((c) => c != null).join(" ")).filter(Boolean);
    if (pre.length) notes.push({ sheet: sheetName, text: pre.join("\n") });

    for (const c of cols) if (!periods.includes(c.label)) periods.push(c.label);

    let section: string | undefined;
    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r] ?? [];
      const label = row[0] == null ? "" : String(row[0]).trim();
      if (!label) continue;
      const values: Record<string, number | null> = {};
      let count = 0;
      for (const c of cols) { const n = toNum(row[c.idx]); values[c.label] = n; if (n !== null) count++; }
      if (count === 0) {
        const textCells = row.slice(1).filter((c) => c != null);
        if (textCells.length === 0) section = label; // section heading like "ASSETS"
        else notes.push({ sheet: sheetName, text: `${label}: ${textCells.join(" | ")}` });
        continue;
      }
      let key = slug(label);
      if (used.has(key)) key = slug(`${sheetName}_${label}`);
      let n = 2; const base = key;
      while (used.has(key)) key = `${base}_${n++}`;
      used.add(key);
      items.push({ key, label, sheet: sheetName, section, values });
    }
  }
  return { fileName, periods, items, notes };
}

export function buildChunks(wb: Workbook): Chunk[] {
  const fmt = (v: number | null) => (v == null ? "-" : Math.round(v * 100) / 100);
  const chunks: Chunk[] = wb.items.map((i) => ({
    id: i.key,
    source: `${i.sheet} › ${i.label}`,
    text: `${i.sheet}${i.section ? " / " + i.section : ""} — ${i.label} [key: ${i.key}]: ` +
      wb.periods.filter((p) => p in i.values).map((p) => `${p}=${fmt(i.values[p])}`).join(", "),
  }));
  wb.notes.forEach((n, idx) => {
    // split long notes into ~800 char pieces
    for (let s = 0; s < n.text.length; s += 800)
      chunks.push({ id: `note_${idx}_${s}`, source: `${n.sheet} (notes)`, text: `${n.sheet} notes: ${n.text.slice(s, s + 800)}` });
  });
  return chunks;
}

/** Compact text listing of the workbook for LLM prompts. */
export function workbookDigest(wb: Workbook, maxItems = 400) {
  const fmt = (v: number | null) => (v == null ? "" : String(Math.round(v * 100) / 100));
  const lines = [`Periods: ${wb.periods.join(" | ")}`, "key | sheet | label | values (in period order)"];
  for (const i of wb.items.slice(0, maxItems))
    lines.push(`${i.key} | ${i.sheet} | ${i.label} | ${wb.periods.map((p) => fmt(i.values[p] ?? null)).join(", ")}`);
  if (wb.notes.length) lines.push("", "Notes:", ...wb.notes.map((n) => `[${n.sheet}] ${n.text.slice(0, 600)}`));
  return lines.join("\n");
}
