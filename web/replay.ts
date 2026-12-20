export type Frame = {
  at: number;
  lines: { text: string; confidence: number; rect: number[] }[];
};
const norm = (s: string) => s.normalize("NFKC").replace(/\s/g, "");
export function revisions(frames: Frame[]) {
  const versions: { file: string; at: number; code: string[] }[] = [];
  for (const f of frames) {
    const lines = f.lines.map((x) => x.text.normalize("NFKC").trim());
    const file = lines.find((x) =>
      /\.(java|py|js|ts|go|cpp|rs|kt)\s*$/i.test(x),
    );
    if (!file) continue;
    const code = lines
      .slice(lines.indexOf(file) + 1)
      .filter((x) => /[=;(){}]/.test(x))
      .slice(0, 60);
    if (code.length < 2) continue;
    const prev = versions.at(-1);
    if (
      prev?.file === file &&
      norm(code.join("\n")) === norm(prev.code.join("\n"))
    )
      continue;
    versions.push({ file, at: f.at, code });
  }
  return versions;
}
// Longest common subsequence. Whitespace-only recognition changes are ignored.
export function diff(a: string[], b: string[]) {
  const table = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] =
        norm(a[i]) === norm(b[j])
          ? 1 + table[i + 1][j + 1]
          : Math.max(table[i + 1][j], table[i][j + 1]);
  let i = 0,
    j = 0;
  const out: { kind: string; text: string }[] = [];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && norm(a[i]) === norm(b[j])) {
      out.push({ kind: " ", text: b[j++] });
      i++;
    } else if (
      i < a.length &&
      (j === b.length || table[i + 1][j] >= table[i][j + 1])
    )
      out.push({ kind: "-", text: a[i++] });
    else out.push({ kind: "+", text: b[j++] });
  }
  return out;
}
