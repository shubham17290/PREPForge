"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import "katex/dist/katex.min.css";

// Renders text with optional LaTeX math, using explicit delimiters only:
//   inline   \( … \)
//   display  \[ … \]   or   $$ … $$
// A single "$" is deliberately NOT a delimiter — GATE CS questions use it as a
// literal symbol (e.g. the end-of-input marker in FIRST/FOLLOW sets).
// KaTeX is loaded lazily, and only when a text actually contains math; until
// then (and during SSR) the raw source is shown, so hydration always matches.

type Segment = { kind: "text"; value: string } | { kind: "math"; tex: string; display: boolean };

const MATH_PATTERN = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;

export function parseMath(text: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(MATH_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ kind: "text", value: text.slice(last, index) });
    const [, dollars, bracket, paren] = match;
    const tex = (dollars ?? bracket ?? paren ?? "").trim();
    if (tex) segments.push({ kind: "math", tex, display: paren === undefined });
    else segments.push({ kind: "text", value: match[0] });
    last = index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: "text", value: text.slice(last) });
  return segments;
}

/** True when `text` contains at least one delimited math expression. */
export function hasMath(text: string | null | undefined): boolean {
  return parseMath(text ?? "").some((segment) => segment.kind === "math");
}

type Katex = typeof import("katex");
let katexPromise: Promise<Katex> | null = null;
function loadKatex(): Promise<Katex> {
  katexPromise ??= import("katex").then((mod) => (mod.default ?? mod) as Katex);
  return katexPromise;
}

export function MathText({ text }: { text: string | null | undefined }) {
  const value = text ?? "";
  const segments = useMemo(() => parseMath(value), [value]);
  const hasMath = segments.some((segment) => segment.kind === "math");
  const [katex, setKatex] = useState<Katex | null>(null);

  useEffect(() => {
    if (!hasMath || katex) return;
    let active = true;
    loadKatex()
      .then((mod) => {
        if (active) setKatex(mod);
      })
      .catch(() => {
        // Network/chunk failure: keep showing the raw source.
      });
    return () => {
      active = false;
    };
  }, [hasMath, katex]);

  if (!hasMath) return <>{value}</>;

  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === "text") return <Fragment key={index}>{segment.value}</Fragment>;
        const source = segment.display ? `\\[${segment.tex}\\]` : `\\(${segment.tex}\\)`;
        if (!katex) {
          return (
            <span key={index} className="font-mono text-[0.95em]">
              {source}
            </span>
          );
        }
        // trust:false + strict:"ignore" → no \href/\url/\html*, KaTeX escapes all input.
        const html = katex.renderToString(segment.tex, {
          displayMode: segment.display,
          throwOnError: false,
          trust: false,
          strict: "ignore",
          maxSize: 20,
          maxExpand: 500,
          output: "htmlAndMathml",
        });
        return (
          <span
            key={index}
            className={segment.display ? "my-2 block overflow-x-auto overflow-y-hidden" : undefined}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </>
  );
}
