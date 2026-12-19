// Minimal markdown: paragraphs, bullet lists, **bold**, `code`. Avoids a dependency.
import type { ReactNode } from "react";

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((t, i) =>
    t.startsWith("**") ? <strong key={i}>{t.slice(2, -2)}</strong> :
    t.startsWith("`") ? <code key={i} className="text-sky-300">{t.slice(1, -1)}</code> : t
  );
}

export default function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <div className="grid gap-2 text-slate-200 leading-relaxed">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l)))
          return <ul key={i} className="list-disc pl-5 grid gap-0.5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ""))}</li>)}</ul>;
        if (/^#{1,4}\s/.test(b)) return <div key={i} className="font-semibold text-slate-100">{inline(b.replace(/^#+\s/, ""))}</div>;
        return <p key={i}>{lines.map((l, j) => <span key={j}>{inline(l)}{j < lines.length - 1 && <br />}</span>)}</p>;
      })}
    </div>
  );
}
