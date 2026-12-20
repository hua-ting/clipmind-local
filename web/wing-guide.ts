import { courses, type Course } from "./courses";
import type { Pack } from "./hub";
import { knowledgeCards } from "./knowledge-cards";
export type Passage = { label: string; body: string; href: string };
// Search only text already delivered to this viewer. No drafts, hidden fields, or raw media.
export function passages(course: Course | undefined, packs: Pack[]) {
  const src: Passage[] = [];
  for (const c of course ? [course] : courses) {
    c.lessons.forEach(([name, idea, example, task], i) => {
      const card = knowledgeCards.find((k) => k.id === c.id + "/" + i);
      src.push({
        label: c.title + " · " + name,
        href: "#course/" + c.id + "/" + i,
        body: [idea, example, task, card?.question, card?.answer]
          .filter(Boolean)
          .join("\n"),
      });
    });
  }
  for (const p of packs) {
    if (
      !p.live ||
      p.blocked ||
      !p.content ||
      (course && course.id !== p.course)
    )
      continue;
    const { title, chapters } = p.content;
    for (const ch of chapters) {
      const body = [ch.note, ch.faq, ch.card, ch.answer, ch.exercise]
        .filter(Boolean)
        .join("\n");
      if (body)
        src.push({
          label: "公开学习包 · " + title + " / " + ch.name,
          body,
          href: "#pack/" + p.id,
        });
    }
  }
  return src;
}
function keywords(q: string) {
  const words = new Set<string>();
  for (const token of q.toLowerCase().match(/[a-z0-9]+|[\u3400-\u9fff]+/g) ||
    []) {
    if (!/^[\u3400-\u9fff]/.test(token) || token.length <= 2) words.add(token);
    else
      for (let i = 0; i < token.length - 1; i++)
        words.add(token.slice(i, i + 2));
  }
  return [...words].filter(
    (w) =>
      ![
        "怎么",
        "如何",
        "什么",
        "为什么",
        "可以",
        "一个",
        "请问",
        "这个",
        "能否",
        "这样",
        "么样",
      ].includes(w),
  );
}
export function lookup(q: string, entries: Passage[]) {
  const tokens = keywords(q);
  const phrase = q.toLowerCase().trim();
  if (!tokens.length) return [];
  return entries
    .map((p) => {
      const label = p.label.toLowerCase();
      const lines = p.body.split("\n");
      const score = (s: string) =>
        tokens.reduce(
          (n, k) => n + (s.includes(k) ? 1 : 0),
          s.includes(phrase) ? 3 : 0,
        );
      const ranked = lines
        .map((text, i) => ({ text, i, n: score(text.toLowerCase()) }))
        .sort((a, b) => b.n - a.n);
      const best = ranked[0];
      const n = best.n * 2 + score(label);
      return {
        ...p,
        n,
        snippet: lines
          .slice(best.i, best.i + 2)
          .join(" ")
          .slice(0, 260),
      };
    })
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3);
}
const preference = "clipmind.qa.default";
export function defaultAnswer() {
  try {
    return localStorage.getItem(preference) === "ollama" ? "ollama" : "extract";
  } catch {
    return "extract";
  }
}
export function rememberAnswer(provider: string) {
  try {
    localStorage.setItem(
      preference,
      provider === "ollama" ? "ollama" : "extract",
    );
    return true;
  } catch {
    return false;
  }
}
