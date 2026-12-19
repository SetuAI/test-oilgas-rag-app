// Tiny safe arithmetic evaluator: numbers, item keys, + - * / ^, parentheses,
// and functions abs/min/max/round. No eval().
import type { Workbook } from "./types";

type Tok = { t: "num" | "id" | "op" | "(" | ")" | ","; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i; while (j < src.length && /[0-9.eE]/.test(src[j])) j++;
      out.push({ t: "num", v: src.slice(i, j) }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) }); i = j; continue;
    }
    if ("+-*/^".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(" || c === ")" || c === ",") { out.push({ t: c, v: c }); i++; continue; }
    throw new Error(`Unexpected character '${c}' in formula`);
  }
  return out;
}

type Node =
  | { k: "num"; v: number }
  | { k: "id"; v: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "fn"; name: string; args: Node[] };

export function parseFormula(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const expect = (t: string) => {
    if (peek()?.t !== t) throw new Error(`Expected '${t}' in formula`);
    p++;
  };
  function expr(): Node {
    let n = term();
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = toks[p++].v; n = { k: "bin", op, a: n, b: term() };
    }
    return n;
  }
  function term(): Node {
    let n = power();
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/")) {
      const op = toks[p++].v; n = { k: "bin", op, a: n, b: power() };
    }
    return n;
  }
  function power(): Node {
    const n = unary();
    if (peek()?.t === "op" && peek().v === "^") { p++; return { k: "bin", op: "^", a: n, b: power() }; }
    return n;
  }
  function unary(): Node {
    if (peek()?.t === "op" && peek().v === "-") { p++; return { k: "neg", a: unary() }; }
    if (peek()?.t === "op" && peek().v === "+") { p++; return unary(); }
    return atom();
  }
  function atom(): Node {
    const tk = toks[p++];
    if (!tk) throw new Error("Unexpected end of formula");
    if (tk.t === "num") return { k: "num", v: parseFloat(tk.v) };
    if (tk.t === "id") {
      if (peek()?.t === "(") {
        p++; const args: Node[] = [];
        if (peek()?.t !== ")") { args.push(expr()); while (peek()?.t === ",") { p++; args.push(expr()); } }
        expect(")");
        return { k: "fn", name: tk.v.toLowerCase(), args };
      }
      return { k: "id", v: tk.v };
    }
    if (tk.t === "(") { const n = expr(); expect(")"); return n; }
    throw new Error(`Unexpected '${tk.v}' in formula`);
  }
  const n = expr();
  if (p < toks.length) throw new Error(`Unexpected '${toks[p].v}' in formula`);
  return n;
}

export function identifiers(n: Node, acc = new Set<string>()): Set<string> {
  if (n.k === "id") acc.add(n.v);
  else if (n.k === "neg") identifiers(n.a, acc);
  else if (n.k === "bin") { identifiers(n.a, acc); identifiers(n.b, acc); }
  else if (n.k === "fn") n.args.forEach((a) => identifiers(a, acc));
  return acc;
}

function evalNode(n: Node, env: (id: string) => number): number {
  switch (n.k) {
    case "num": return n.v;
    case "id": return env(n.v);
    case "neg": return -evalNode(n.a, env);
    case "bin": {
      const a = evalNode(n.a, env), b = evalNode(n.b, env);
      if (n.op === "+") return a + b;
      if (n.op === "-") return a - b;
      if (n.op === "*") return a * b;
      if (n.op === "/") return b === 0 ? NaN : a / b;
      return Math.pow(a, b);
    }
    case "fn": {
      const v = n.args.map((a) => evalNode(a, env));
      if (n.name === "abs") return Math.abs(v[0]);
      if (n.name === "min") return Math.min(...v);
      if (n.name === "max") return Math.max(...v);
      if (n.name === "round") return Math.round(v[0]);
      throw new Error(`Unknown function ${n.name}()`);
    }
  }
}

export type Shocks = Record<string, number>; // item key -> % change

/** Evaluate a formula for every period. Unknown keys throw; blank cells yield null. */
export function evaluate(
  wb: Workbook,
  formula: string,
  periods: string[] = wb.periods,
  shocks: Shocks = {}
): Record<string, number | null> {
  const ast = parseFormula(formula);
  const byKey = new Map(wb.items.map((i) => [i.key, i]));
  for (const id of identifiers(ast)) {
    if (!byKey.has(id)) throw new Error(`Unknown item key '${id}'`);
  }
  const out: Record<string, number | null> = {};
  for (const per of periods) {
    let missing = false;
    const v = evalNode(ast, (id) => {
      const raw = byKey.get(id)!.values[per];
      if (raw == null) { missing = true; return 0; }
      return raw * (1 + (shocks[id] ?? 0) / 100);
    });
    out[per] = missing || !Number.isFinite(v) ? null : v;
  }
  return out;
}

export function safeEvaluate(wb: Workbook, formula: string, periods?: string[], shocks?: Shocks) {
  try { return { values: evaluate(wb, formula, periods, shocks), error: null as string | null }; }
  catch (e) { return { values: null, error: (e as Error).message }; }
}

export const isQuarter = (p: string) => /\bQ[1-4]\b|H[12]\b|^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(p);

export function selectPeriods(wb: Workbook, which: "quarters" | "years" | "all") {
  if (which === "all") return wb.periods;
  const q = wb.periods.filter(isQuarter);
  const y = wb.periods.filter((p) => !isQuarter(p));
  const pick = which === "quarters" ? q : y;
  return pick.length ? pick : wb.periods;
}
