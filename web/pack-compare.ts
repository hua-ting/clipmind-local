import type { Chapter, Material, Pack } from "./hub";

const fields: [keyof Chapter, string][] = [
  ["name", "章节标题"],
  ["note", "笔记"],
  ["faq", "难点与问答"],
  ["card", "知识卡片"],
  ["answer", "卡片答案"],
  ["quiz", "自测题"],
  ["solution", "参考答案"],
  ["exercise", "实践练习"],
  ["resource", "补充资料"],
  ["lesson", "关联小节"],
  ["second", "视频时间（秒）"],
  ["model", "生成模型"],
  ["provider", "生成服务"],
  ["recipe", "生成模板"],
  ["credit", "章节来源"],
];

function describe(c: Chapter, k: keyof Chapter) {
  if (k === "credit")
    return c.credit
      ? c.credit.owner + " · " + c.credit.id + " v" + c.credit.version
      : "";
  if (k === "lesson" && c.lesson !== undefined) return String(c.lesson + 1);
  return String(c[k] ?? "");
}
const byline = (m: Material) =>
  m.contributions
    ?.map((c) => (c.name || "匿名学习者") + " · " + c.kind)
    .join("，") || "";

// Resolve unchanged names before falling back to position for a renamed chapter.
export function changes(before: Material, after: Material) {
  const rows: { field: string; old: string; next: string }[] = [];
  function add(field: string, old: string, next: string) {
    if (old !== next) rows.push({ field, old, next });
  }
  add("标题", before.title, after.title);
  add("总结", before.summary, after.summary);
  add("本版协作者", byline(before), byline(after));
  add(
    "整理方式",
    before.ai ? "AI 辅助" : "手动",
    after.ai ? "AI 辅助" : "手动",
  );
  add(
    "校对",
    before.checked ? "已校对" : "未校对",
    after.checked ? "已校对" : "未校对",
  );
  const taken = new Set<number>();
  const positions = after.chapters.map((c) => {
    const i = before.chapters.findIndex(
      (old, j) => old.name === c.name && !taken.has(j),
    );
    if (i >= 0) taken.add(i);
    return i;
  });
  after.chapters.forEach((c, i) => {
    let j = positions[i];
    if (j < 0 && before.chapters[i] && !taken.has(i)) {
      j = i;
      taken.add(i);
    }
    const old = before.chapters[j];
    if (!old) {
      add("新增章节", "", c.name);
      return;
    }
    if (i !== j) add(c.name + " · 顺序", String(j + 1), String(i + 1));
    for (const [k, label] of fields)
      add(c.name + " · " + label, describe(old, k), describe(c, k));
  });
  before.chapters.forEach((c, i) => {
    if (!taken.has(i)) add("移除章节", c.name, "");
  });
  return rows;
}

const textOf = (c: Chapter) =>
  [c.note, c.faq, c.card, c.answer, c.quiz, c.solution, c.exercise, c.resource]
    .join("")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
function grams(s: string) {
  const keys = new Set<string>();
  for (let i = 0; i < s.length - 2; i++) keys.add(s.slice(i, i + 3));
  return keys;
}
// A local warning only. Never send notes or unselected parts for matching.
export function similarParts(content: Material, peers: Pack[]) {
  const index = content.chapters.map((c) => textOf(c));
  const gramsByChapter = index.map(grams);
  const best = index.map(() => ({ score: 0, name: "", href: "" }));
  function visit(
    text: string,
    name: string,
    href: string,
    limit = index.length,
  ) {
    if (text.length < 8) return;
    let keys: Set<string> | undefined;
    for (let i = 0; i < limit; i++) {
      const own = index[i];
      if (best[i].score === 1 || own.length < 8) continue;
      let score = Number(text === own);
      if (!score) {
        if (
          Math.min(own.length, text.length) <
          Math.max(14, 0.7 * Math.max(text.length, own.length))
        )
          continue;
        keys ??= grams(text);
        let count = 0;
        for (const key of gramsByChapter[i]) if (keys.has(key)) count++;
        score = (2 * count) / (keys.size + gramsByChapter[i].size);
      }
      if (score >= 0.8 && score > best[i].score)
        best[i] = { score, name, href };
    }
  }
  index.forEach((t, i) => visit(t, "本次预览的第 " + (i + 1) + " 章", "", i));
  for (const p of peers) {
    if (!p.live || p.blocked || !p.content) continue;
    p.content.chapters.forEach((c, j) =>
      visit(
        textOf(c),
        p.content!.title + " · " + c.name,
        "#pack/" + p.id + "/" + j,
      ),
    );
  }
  return best.flatMap((b, i) => (b.score ? [{ ...b, index: i }] : []));
}
