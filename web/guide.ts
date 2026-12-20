import { type Frame, revisions, diff } from "./replay";
import { time, type Hit } from "./knowledge";

export type Step = {
  frame: Frame;
  start: number;
  label: string;
  body: string;
  focus: number;
  included: boolean;
};
const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s/g, "").toLowerCase();
const signature = (f: Frame) => f.lines.map((l) => norm(l.text)).join("|");
const titleFrom = (s: string) =>
  s
    .split(/[。！？!?\n]/)[0]
    .replace(/^(我们|现在|再来|最后|然后|先)+/, "")
    .slice(0, 64);

export function buildGuide(
  frames: Frame[],
  subs: Hit[],
  duration: number,
): Step[] {
  const versions = revisions(frames);
  const code = new Map(versions.map((v) => [v.at, v]));
  // Keep short code revisions, ignoring repeated closing frames and static slides.
  const distinct: Frame[] = [];
  for (const f of frames) {
    const last = distinct.at(-1);
    if (
      last &&
      (signature(f) === signature(last) ||
        (!code.has(f.at) && (duration - f.at < 1 || f.at - last.at < 2)))
    )
      continue;
    distinct.push(f);
  }
  // Bound long manuals while keeping the start of every selected interval.
  const sampled =
    distinct.length > 40
      ? Array.from(
          { length: 40 },
          (_, i) => distinct[Math.round((i * (distinct.length - 1)) / 39)],
        )
      : distinct;
  const groups: Hit[][] = sampled.map(() => []);
  for (const line of subs)
    groups[
      Math.max(
        0,
        sampled.findLastIndex((f) => f.at <= line.start + 0.8),
      )
    ]?.push(line);
  return sampled.map((frame, i) => {
    const prev = sampled[i - 1];
    const current = code.get(frame.at);
    const old = prev && code.get(prev.at);
    const known = new Set(prev?.lines.map((l) => norm(l.text)));
    const added = current
      ? diff(old?.file === current.file ? old!.code : [], current.code)
          .filter((d) => d.kind === "+")
          .map((d) => norm(d.text))
      : [];
    const candidates = frame.lines
      .map((l, j) => {
        const changed = !known.has(norm(l.text));
        const score = current
          ? added.includes(norm(l.text))
            ? 1
            : 0
          : changed && l.text.length > 1 && l.confidence >= 0.6
            ? l.rect[3]
            : 0;
        return { score, j };
      })
      .filter((v) => v.score > 0)
      .sort((a, b) => b.score - a.score);
    const focus = candidates[0]?.j ?? -1;
    const heading = frame.lines[focus]?.text.trim();
    const lines = groups[i];
    const speech = lines
      .slice(0, 5)
      .map((l) => l.text.trim())
      .join(" ")
      .replace(/([。！？]) /g, "$1");
    const label =
      (!current && heading) || titleFrom(speech) || heading || "核对画面";
    const body =
      speech ||
      frame.lines
        .filter((_, k) => k !== focus)
        .slice(0, 4)
        .map((l) => l.text)
        .join("\n") ||
      "";
    return {
      frame,
      start: Math.min(frame.at, lines[0]?.start ?? Infinity),
      label,
      body,
      focus,
      included: true,
    };
  });
}
export const src = (id: string, step: Step) =>
  "/api/media/" + id + "/frames/" + step.frame.at;
export const replay = (id: string, step: Step) =>
  location.origin + "/?media=" + id + "&t=" + step.start;
export function box(s: Step) {
  const r = s.frame.lines[s.focus]?.rect;
  if (!r || r.length !== 4 || !r.every(Number.isFinite)) return;
  const [x, y, w, h] = r;
  return {
    left: x * 100 + "%",
    top: y * 100 + "%",
    width: w * 100 + "%",
    height: h * 100 + "%",
  };
}
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const md = (s: string) =>
  s.replace(/[\\`*_{}[\]()<>#+.!|~-]/g, (c) => "\\" + c);
export function markdownGuide(id: string, title: string, steps: Step[]) {
  return [
    "# " + md(title),
    "ClipMind · 自动整理，请核对原片。截图和回放需要本机服务。",
    ...steps.map((s, i) =>
      [
        "## " + (i + 1) + ". " + md(s.label),
        md(s.body).replaceAll("\n", "  \n"),
        "![步骤 " + (i + 1) + "](" + location.origin + src(id, s) + ")",
        s.frame.lines[s.focus]
          ? "画面重点 · " + md(s.frame.lines[s.focus].text)
          : "",
        "[回看 " + time(s.start) + "](" + replay(id, s) + ")",
      ]
        .filter(Boolean)
        .join("\n\n"),
    ),
  ].join("\n\n");
}
async function inlineImage(path: string) {
  const r = await fetch(path);
  if (!r.ok) throw Error("无法读取截图，请检查本机服务后重试。");
  const blob = await r.blob();
  if (blob.type !== "image/jpeg") throw Error("原帧格式异常，请检查素材。");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("截图读取失败。"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}
export async function offlineGuide(id: string, title: string, steps: Step[]) {
  const blocks: string[] = [];
  for (const [i, s] of steps.entries()) {
    const image = await inlineImage(src(id, s));
    const rect = box(s);
    const highlight = rect
      ? '<span style="' +
        Object.entries(rect)
          .map(([k, v]) => k + ":" + v)
          .join(";") +
        '"></span>'
      : "";
    blocks.push(
      '<article><a href="' +
        escape(replay(id, s)) +
        '">回看 ' +
        time(s.start) +
        "</a><h2><b>" +
        String(i + 1).padStart(2, "0") +
        "</b> " +
        escape(s.label) +
        "</h2><p>" +
        escape(s.body) +
        '</p><figure><img alt="步骤 ' +
        (i + 1) +
        '" src="' +
        image +
        '">' +
        highlight +
        "</figure></article>",
    );
  }
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    escape(title) +
    "</title><style>body{font:16px/1.65 system-ui,sans-serif;color:#172f2c;max-width:840px;margin:auto;padding:4vw;overflow-wrap:anywhere}a,b,small{color:#076956}a{float:right}b{margin-right:10px}article{border-top:1px solid #d3e4dc;padding:18px 0;break-inside:avoid}figure{position:relative;margin:0}img{display:block;width:100%;border-radius:9px}span{position:absolute;outline:3px solid #ffae36;border-radius:3px;outline-offset:2px}p{white-space:pre-wrap}@media print{body{padding:0;font-size:11pt}article{padding:6px 0}}</style><body><small>ClipMind　 /　 操作手册　 ·　 " +
    steps.length +
    " 步</small><h1>" +
    escape(title) +
    "</h1><p>根据录屏自动整理，请核对原片。回放链接需在来源电脑启动 ClipMind。</p>" +
    blocks.join("") +
    "</body></html>"
  );
}
