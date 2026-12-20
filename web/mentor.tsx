import { useState, useEffect, useRef } from "react";
import { ArrowRight, Download, Sparkles, Orbit } from "lucide-react";
import { type Day, type Hub, dayKey, courseLink } from "./hub";
import { type Course, courses } from "./courses";
import { Dialog, scenes } from "./edition";
import "./mentor.css";

type Pace = (course: Course) => number;
export function Stars({
  course,
  progress,
  tags,
  labels,
}: {
  course: Course;
  progress: Pace;
  tags: Record<string, string[]>;
  labels: Record<string, string>;
}) {
  const [center, select] = useState(course);
  const points = courses
    .filter((c) => c !== center)
    .map((c) => {
      const shared = tags[c.id].filter((t) => tags[center.id].includes(t));
      return {
        c,
        shared,
        weight: shared.length * 2 + Number(c.category === center.category),
      };
    })
    .filter((x) => x.weight)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6);
  return (
    <section className="skyLinks">
      <div>
        <h2>
          <Orbit />
          知识星图
        </h2>
        <p>从一个熟悉的概念，找到下一门课。</p>
        <div className="skyOrbit">
          <svg aria-hidden="true" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="38" />
            {points.map(({ c }, i) => (
              <path
                key={c.id}
                d={"M50 50 L" + coords(i, points.length).join(" ")}
              />
            ))}
          </svg>
          <strong>{labels[center.id]}</strong>
          {points.map(({ c }, i) => {
            const [x, y] = coords(i, points.length);
            return (
              <button
                key={c.id}
                style={{ left: x + "%", top: y + "%" }}
                onClick={() => select(c)}
                title={c.title}
              >
                {labels[c.id]}
              </button>
            );
          })}
        </div>
      </div>
      <div className="linkList">
        <small>当前课程 · {progress(center)}%</small>
        <h3>{center.title}</h3>
        <a href={"#course/" + center.id}>
          进入课程 <ArrowRight />
        </a>
        {points.map(({ c, shared }) => (
          <a key={c.id} href={"#garden/" + c.id}>
            <strong>{c.title}</strong>
            <small>
              {shared.length
                ? "共同概念 · " + shared.join(" / ")
                : "同属" + c.category}
              {" · "}
              {progress(c)}%
            </small>
          </a>
        ))}
        {center !== course && (
          <button onClick={() => select(course)}>
            回到{labels[course.id]}
          </button>
        )}
      </div>
    </section>
  );
}
function coords(i: number, n: number) {
  const a = (2 * Math.PI * i) / n - Math.PI / 2;
  return [50 + 38 * Math.cos(a), 50 + 38 * Math.sin(a)];
}
type Focus = { title: string; detail: string; link: string; answer?: string };
export function Mentor({
  hub,
  focus,
  week,
}: {
  hub: Hub;
  focus: Focus;
  week: Day[];
}) {
  const sum = (k: "quizzes" | "reviews" | "misses") =>
    week.reduce((n, d) => n + (d[k] || 0), 0);
  const count = week.reduce(
    (n, d) => n + Object.keys(d.lessons || {}).length,
    0,
  );
  const summary =
    "近七天完成 " +
    count +
    " 节，复习 " +
    sum("reviews") +
    " 次，自测 " +
    sum("quizzes") +
    " 次，其中答错 " +
    sum("misses") +
    " 次。";
  const [models, setModels] = useState<string[]>([]),
    [model, choose] = useState(""),
    [busy, lock] = useState(false),
    [error, warn] = useState("");
  const [reading, set] = useState<{
    summary: string;
    source: string;
  }>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const text = [
    summary,
    "学习目标：" + (hub.me.prefs?.goal || "未设置"),
    "下一步：" + focus.title,
    focus.detail,
    focus.answer
      ? "课程解析：" + focus.answer + "。请据此设计一道举一反三的练习。"
      : "请给出一项可执行的练习。",
  ]
    .join("\n")
    .slice(0, 2200);
  async function run() {
    const check = !models.length;
    const control = new AbortController();
    active.current = control;
    lock(true);
    warn("");
    try {
      const response = check
        ? await fetch("/api/study/models", { signal: control.signal })
        : await fetch("/api/study/notes", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-ClipMind": "local",
            },
            body: JSON.stringify({
              provider: "ollama",
              mentor: true,
              text,
              model,
            }),
            signal: control.signal,
          });
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      if (check) {
        if (!data.models?.length)
          throw Error("未找到本地模型，请启动 Ollama，仍可按下方建议学习。");
        setModels(data.models);
        choose(data.models[0]);
      } else set({ ...data, source: text });
    } catch (e) {
      if (!control.signal.aborted)
        warn(e instanceof Error ? e.message : "暂时无法生成周报");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="cmPanel mentor">
      <div>
        <small>学习导师　 /　 {dayKey()}</small>
        <h2>{focus.title}</h2>
        <p>{focus.detail}</p>
        <a className="primary" href={focus.link}>
          现在就去 <ArrowRight />
        </a>
      </div>
      <div>
        <h3>
          <Sparkles />
          我的一周
        </h3>
        <p>{summary}</p>
        <small>
          可用本机 Ollama 解读统计、目标与建议（含错题解析），结果仅本次显示。
        </small>
        <div className="cmActions">
          {models.length > 0 && (
            <select
              disabled={busy}
              value={model}
              aria-label="周报模型"
              onChange={(e) => choose(e.target.value)}
            >
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          )}
          <button disabled={busy} onClick={run}>
            {busy ? "请稍候…" : models.length ? "生成 AI 周报" : "查看本机模型"}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {reading && reading.source === text && (
          <div className="coachResult" role="status">
            <small>AI 建议 · 请对照记录核实</small>
            <p>{reading.summary}</p>
          </div>
        )}
      </div>
    </section>
  );
}
export function Trail({ row, hub }: { row?: Day; hub: Hub }) {
  const list = Object.keys(row?.lessons || {}).map((k) => {
    const [type, id, n, index] = k.split("/");
    if (type === "course") {
      const c = courses.find((c) => c.id === id);
      return c && c.lessons[+n]
        ? { href: "#course/" + id + "/" + n, title: c.lessons[+n][0] }
        : null;
    }
    if (type === "external") {
      const s = hub.sources.find((s) => s.id === "external-" + id);
      return s ? { href: courseLink(s.id), title: s.title } : null;
    }
    const pack = hub.packs.find(
      (p) => p.id === id && p.live && p.version === +n,
    );
    return pack?.content?.chapters[+index]
      ? { href: "#pack/" + id, title: pack.content.chapters[+index].name }
      : null;
  });
  return list.length ? (
    <ol className="journalTrail">
      {list.map((item, i) => (
        <li key={i}>
          {item ? <a href={item.href}>{item.title} ↗</a> : "内容已更新或下架"}
        </li>
      ))}
    </ol>
  ) : null;
}

export function Poster({
  period,
  days,
  completed,
  reviews,
}: {
  period?: string;
  days: number;
  completed: number;
  reviews: number;
}) {
  const [open, show] = useState(false),
    [scene, choose] = useState(0);
  const [preview, set] = useState(""),
    [error, warn] = useState("");
  useEffect(() => {
    if (!open) return;
    let live = true;
    set("");
    warn("");
    const image = new Image();
    image.onload = () => {
      if (!live) return;
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1440;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        warn("此浏览器无法绘制海报。");
        return;
      }
      ctx.fillStyle = "#fcf8e9";
      ctx.fillRect(0, 0, 1080, 1440);
      const factor = Math.max(1080 / image.width, 840 / image.height);
      const w = image.width * factor,
        h = image.height * factor;
      ctx.drawImage(image, (1080 - w) / 2, (840 - h) / 2, w, h);
      ctx.fillRect(0, 840, 1080, 600);
      const write = (
        text: string,
        x: number,
        y: number,
        size: number,
        color = "#133e32",
      ) => {
        ctx.fillStyle = color;
        ctx.font = "bold " + size + "px 'Songti SC','SimSun',serif";
        ctx.fillText(text, x, y);
      };
      write("ClipMind    /    " + scenes[scene].title, 74, 938, 39);
      write(dayKey(), 770, 938, 36);
      write(
        period ? period + " · 学习回顾" : "我的学习足迹",
        74,
        1074,
        period ? 65 : 85,
      );
      [
        [period ? "学习" : "近四周学习", days + " 天"],
        [
          period ? "完成小节" : "累计学完",
          completed + (period ? " 节次" : " 门"),
        ],
        [period ? "复习" : "累计复习", reviews + " 次"],
      ].forEach(([k, n], i) => {
        write(k as string, 76 + i * 320, 1198, 34, "#56695c");
        write(n as string, 76 + i * 320, 1293, 60);
      });
      ctx.fillStyle = "#ae492e";
      ctx.fillRect(76, 1360, 930, 6);
      set(canvas.toDataURL("image/png"));
    };
    image.onerror = () => live && warn("插画加载失败，请换一幅。");
    image.src = scenes[scene].image;
    return () => {
      live = false;
    };
  }, [open, scene, days, completed, reviews, period]);
  return (
    <>
      <button onClick={() => show(true)}>
        {period ? "制作分享海报" : "制作成果海报"}
      </button>
      {open && (
        <Dialog variant="poster" title="成果海报" close={() => show(false)}>
          <h2>成果海报</h2>
          <p>仅包含日期和统计，图片保存在你的设备上。</p>
          <select
            aria-label="海报插画"
            value={scene}
            onChange={(e) => choose(+e.target.value)}
          >
            {scenes.map((s, i) => (
              <option value={i} key={i}>
                {s.title}
              </option>
            ))}
          </select>
          {preview ? (
            <>
              <img src={preview} alt="学习足迹海报预览" />
              <a
                className="primary"
                href={preview}
                download={"ClipMind-" + dayKey() + ".png"}
              >
                <Download />
                下载 PNG
              </a>
            </>
          ) : (
            <p role="status">{error || "正在绘制…"}</p>
          )}
        </Dialog>
      )}
    </>
  );
}
