import { useState, useEffect, useRef } from "react";
import { community } from "./community-api";
import { courses } from "./courses";
import { type ReviewRecord } from "./knowledge-cards";

export type Chapter = {
  analysisId?: string;
  provider?: string;
  model?: string;
  recipe?: string;
  credit?: { owner: string; id: string; version: number };
  name: string;
  lesson?: number;
  second?: number;
  note: string;
  card: string;
  answer: string;
  quiz: string;
  solution: string;
  exercise: string;
  faq: string;
  resource: string;
};
export type Material = {
  contributions?: { kind: string; name?: string }[];
  title: string;
  summary: string;
  chapters: Chapter[];
  ai: boolean;
  checked: boolean;
  at?: number;
};
export type Feedback = {
  text: string;
  version: number;
  at: number;
  signed?: boolean;
  kind?: string;
  accepted?: number;
};
export type Rating = { clarity: number; accuracy: number; practice: number };
export type Pack = {
  id: string;
  owner: string;
  course: string;
  own: boolean;
  live: boolean;
  blocked?: boolean;
  version: number;
  updated: number;
  draft?: Material;
  content?: Material;
  revision?: number;
  selection?: { skip: number[]; hidden: string[] };
  credit?: { id: string; owner: string; version: number };
  published?: boolean;
  reusable?: number;
  reuseCount?: number;
  helpful: number;
  unhelpful: number;
  vote: number;
  uses: number;
  saves: number;
  saved: boolean;
  joined: boolean;
  quality?: Rating & { count: number };
  myRating?: Rating;
  mySuggestion?: Feedback;
  suggestions?: Record<string, Feedback>;
  reports?: Record<string, Feedback>;
};
export type Prefs = {
  goal: string;
  minutes: number;
  weeks: number;
  level: string;
  format: string;
  category: string;
  start: string;
};
export type Day = {
  seconds?: number;
  lessons?: Record<string, true>;
  quizzes?: number;
  misses?: number;
  reviews?: number;
};
export type Profile = {
  published: boolean;
  bio: string;
  skills: string;
  courses: string;
  routes: string;
  timeline: string;
};
export type Work = {
  gallery?: boolean;
  course?: string;
  id: string;
  title: string;
  text: string;
  at: number;
  published: boolean;
  mime?: string;
};
export type Evidence = { label: string; link: string; text: string };
export type Turn = {
  id: string;
  scope: string;
  question: string;
  answer: string;
  sources: Evidence[];
  at: number;
  provider: string;
  model: string;
};
export type Person = {
  analysisStats?: {
    generated?: number;
    publicHits?: number;
    privateHits?: number;
    merged?: number;
    models?: Record<
      string,
      {
        calls: number;
        input?: number;
        output?: number;
        cached?: number;
        unknown?: number;
      }
    >;
  };
  qaCards?: Record<string, Turn>;
  days?: Record<string, Day>;
  saved?: Record<string, number>;
  joined?: Record<string, number>;
  completed?: Record<string, true>;
  wrong?: Record<string, string>;
  deck?: Record<string, ReviewRecord>;
  prefs?: Prefs;
  following?: Record<string, number>;
  seen?: number;
  profile?: Profile;
  works?: Record<string, Work>;
};
type Data = {
  group?: "A" | "B";
  username: string;
  moderator: boolean;
  featured?: string[];
  packs: Pack[];
  me: Person;
};
export type Source = {
  id: string;
  title: string;
  url?: string;
  category: string;
  withdrawn?: boolean;
};
const empty: Data = { username: "", moderator: false, packs: [], me: {} };
export const dayKey = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const courseLink = (id: string) =>
  id.startsWith("external-")
    ? "#recommendations/" + id.slice(9)
    : "#course/" + id;
export const chapterKey = (pack: Pack, index: number) =>
  ["pack", pack.id, pack.version, index].join("/");
export const score = (p: Pack) =>
  ((p.helpful + 2) / (p.helpful + p.unhelpful + 4)) *
  Math.log2(2 + p.helpful + p.uses + p.saves);
export const promptLogin = () => {
  const panel = document.getElementById("progress-account");
  if (panel instanceof HTMLDetailsElement) {
    panel.open = true;
    if (panel.getBoundingClientRect().bottom <= 0)
      panel.scrollIntoView({ block: "start" });
    panel.querySelector("button")?.focus({ preventScroll: true });
  }
};
export function useHub(user: string, enabled: boolean, where: string) {
  const [data, set] = useState<Data>(empty);
  const [sources, setSources] = useState<Source[]>(courses);
  const [ready, mark] = useState<string>();
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [revision, bump] = useState(0);
  const current = useRef(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const self = data.username === user ? data : empty;
  useEffect(() => {
    if (where !== "pack-new/work") material = [];
    else if (user)
      return () => {
        material = [];
      };
  }, [user, where]);
  async function load() {
    const ticket = ++current.current;
    try {
      const [result, external] = await Promise.all([
        community<Data>("hub"),
        community<Source[]>("recommendations"),
      ]);
      if (ticket !== current.current || result.username !== user) return;
      set(result);
      setSources([
        ...courses,
        ...external
          .filter((c) => !c.withdrawn)
          .map((c) => ({ ...c, id: "external-" + c.id })),
      ]);
      warn((old) => (old === "学习数据读取失败" ? "" : old));
      mark(user);
    } catch (e) {
      if (ticket === current.current) warn("学习数据读取失败");
    }
  }
  useEffect(() => {
    if (!enabled) return;
    const reset = ++generation.current;
    pending.current = false;
    lock(false);
    warn("");
    mark(undefined);
    set(empty);
    const refresh = () => {
      if (document.visibilityState === "visible" && !pending.current)
        void load();
    };
    void load();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      current.current++;
      generation.current = reset + 1;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, [user, enabled]);
  // Returning via a hash link does not focus the window again. Pull in other
  // learners' edits and withdrawals without resetting the current account.
  useEffect(() => {
    if (
      enabled &&
      ready === user &&
      !pending.current &&
      /^(?:pack|packs|pack-edit|pack-copy|works|portfolio)(?:\/|$)/.test(where)
    )
      void load();
  }, [where]);
  async function change(action: string, body: object = {}) {
    if (!user) {
      promptLogin();
      return;
    }
    if (pending.current) return;
    pending.current = true;
    lock(true);
    warn("");
    const token = generation.current;
    try {
      const result = await community<{ id: string }>("hub/" + action, "POST", {
        ...body,
        username: user,
      });
      if (token !== generation.current) return;
      await load();
      if (token !== generation.current) return;
      bump((r) => r + 1);
      return result;
    } catch (e) {
      if (token === generation.current)
        warn(e instanceof Error ? e.message : "暂时无法保存");
    } finally {
      if (token === generation.current) {
        pending.current = false;
        lock(false);
      }
    }
  }
  async function signal(key: string, passed?: boolean) {
    if (!enabled || !user) return;
    try {
      await community("hub/signal", "POST", {
        username: user,
        key,
        exercise: passed !== undefined,
        passed,
      });
    } catch {
      /* Measurement is best effort and must not block learning. */
    }
  }
  async function event(
    type: string,
    key: string,
    right?: boolean,
    seconds?: number,
  ) {
    if (!enabled || !user) return;
    const token = generation.current;
    try {
      await community("hub/event", "POST", {
        username: user,
        day: dayKey(),
        type,
        key,
        right,
        seconds,
      });
      if (token === generation.current) await load();
    } catch (e) {
      if (token === generation.current)
        warn(e instanceof Error ? e.message : "学习活动暂未同步");
    }
  }
  useEffect(() => {
    if (
      !enabled ||
      !user ||
      !(
        /^(course|pack|review|recommendations|routes|practice)\//.test(where) ||
        where === "review" ||
        where === "practice"
      )
    )
      return;
    let last = Date.now(),
      start = last;
    const active = () => {
      const now = Date.now();
      if (now - last > 120000) start = now;
      last = now;
    };
    const tick = () => {
      const now = Date.now(),
        seconds = Math.floor((now - start) / 1000);
      start = now;
      if (seconds >= 3 && seconds <= 60 && now - last <= 120000)
        void event("time", "", undefined, seconds);
    };
    const visible = () => {
      if (document.hidden) tick();
      else start = last = Date.now();
    };
    const timer = window.setInterval(() => {
      if (!document.hidden) tick();
    }, 30000);
    for (const name of ["pointerdown", "keydown", "scroll"])
      window.addEventListener(name, active);
    document.addEventListener("visibilitychange", visible);
    return () => {
      if (!document.hidden) tick();
      window.clearInterval(timer);
      for (const name of ["pointerdown", "keydown", "scroll"])
        window.removeEventListener(name, active);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [enabled, user, where]);
  const notices = self.packs.filter(
    (p) =>
      p.live &&
      !p.own &&
      p.updated > (self.me.seen || 0) &&
      (p.updated > (self.me.following?.[p.owner] ?? Infinity) ||
        p.updated > (self.me.joined?.[p.id] ?? Infinity) ||
        p.updated > (self.me.saved?.[p.id] ?? Infinity)),
  );
  const cards = self.packs.flatMap((p) =>
    p.live && p.joined
      ? p.content!.chapters.flatMap((c, i) => {
          const key = chapterKey(p, i);
          return c.card
            ? [
                {
                  p,
                  c,
                  key,
                  index: i,
                  record: self.me.deck?.[key] ?? { due: 0, stage: 0 },
                },
              ]
            : [];
        })
      : [],
  );
  return {
    ...self,
    reviewItems: [
      ...cards.map((v) => ({
        key: v.key,
        title: v.p.content!.title + " / " + v.c.name,
        link: "#pack/" + v.p.id,
        question: v.c.card,
        answer: v.c.answer,
        record: v.record,
      })),
      ...Object.values(self.me.qaCards || {}).map((t) => ({
        key: "qa/" + t.id,
        title: "课程问答",
        link: t.sources[0]?.link || "#ask",
        question: t.question,
        answer: t.answer,
        record: self.me.deck?.["qa/" + t.id] ?? { due: 0, stage: 0 },
      })),
    ],
    user,
    sources,
    ready: ready === user,
    error,
    warn,
    busy,
    change,
    event,
    signal,
    revision,
    notices,
    cards,
    retry: () => {
      warn("");
      void load();
    },
    reload: load,
  };
}
export type Hub = ReturnType<typeof useHub>;
export type Segment = {
  text: string;
  name: string;
  second?: number;
  lesson?: number;
  frame?: string;
};
let material: Segment[] = [];
export function prepareMaterial(parts: Segment[]) {
  material = parts;
}
export function getMaterial() {
  return material;
}
