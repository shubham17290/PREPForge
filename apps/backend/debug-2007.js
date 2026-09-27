const fs = require("fs");

const t = fs.readFileSync(
  "data/raw/CS/question_papers/2007_ocr.txt",
  "utf8"
);

const r =
  /\bQ\s*\.?\s*(\d{1,3})(?:\s*[\.\):\-])?\s+/gi;

const a = [...t.matchAll(r)].map((m) => ({
  n: Number(m[1]),
  i: m.index,
  after: t
    .slice(
      (m.index || 0) + m[0].length,
      (m.index || 0) + m[0].length + 100
    )
    .replace(/\s+/g, " "),
}));

console.log(
  a
    .map(
      (x) =>
        "Q" +
        x.n +
        " @" +
        x.i +
        " => " +
        x.after
    )
    .join("\n")
);
