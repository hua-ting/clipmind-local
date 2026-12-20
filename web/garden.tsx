import { useState, useEffect } from "react";
import { ArrowRight, Check, Flower2, Leaf, Sprout } from "lucide-react";
import { recent, storage } from "./recent";
import { Meadow } from "./meadow";
import { Stars } from "./mentor";
import { courses, type Course } from "./courses";
import { community } from "./community-api";
import type { Hub } from "./hub";
import type { Shelf } from "./platform";
import { Cover } from "./cover";
import "./garden.css";

const tags: Record<string, string[]> = {
  photo: ["画面", "视觉", "拍摄"],
  cut: ["拍摄", "画面", "表达"],
  color: ["画面", "视觉", "设计"],
  sheet: ["数据", "表格"],
  slides: ["视觉", "设计", "表达", "数据"],
  english: ["交流", "听说", "表达"],
  listen: ["听说", "交流", "记忆"],
  recall: ["记忆", "笔记", "复习"],
};
const duration: Record<string, number> = {
  sheet: 10,
  photo: 5,
  cut: 15,
  english: 5,
  slides: 10,
  color: 10,
  listen: 15,
  recall: 5,
};
const label: Record<string, string> = {
  sheet: "表格",
  photo: "摄影",
  cut: "剪辑",
  english: "口语",
  slides: "演示",
  color: "配色",
  listen: "听力",
  recall: "记忆",
};
for (const course of courses) {
  tags[course.id] ??= course.tags ?? [course.category];
  label[course.id] ??= course.label ?? course.title.slice(0, 2);
  duration[course.id] ??= course.minutes ?? 5;
}
type Scores = Record<string, number>;
function ranked(
  hub: Hub,
  shelf: Shelf,
  progress: (c: Course) => number,
  hot: Scores,
  peers: Scores,
  seen: string[],
) {
  const prefs = hub.me.prefs;
  const signals = courses.filter(
    (c) => shelf[c.id]?.saved || shelf[c.id]?.updated || seen.includes(c.id),
  );
  const peak = Math.max(1, ...Object.values(hot));
  return courses
    .map((c) => {
      const id = c.id,
        p = progress(c),
        wrong = hub.me.wrong?.["course/" + id];
      const reasons: [number, string][] = [];
      if (wrong) reasons.push([14, "自测还有一道错题"]);
      if (p > 0 && p < 100) reasons.push([10, "已学 " + p + "%，接着学"]);
      if (shelf[id]?.saved) reasons.push([6, "已加入收藏"]);
      if (prefs?.category === c.category)
        reasons.push([8, "符合你的" + c.category + "目标"]);
      if (
        prefs &&
        [label[id], ...tags[id], ...c.title.split(/[： ]/)].some((t) =>
          prefs.goal.toLowerCase().includes(t.toLowerCase()),
        )
      )
        reasons.push([5, "与你的计划关键词相符"]);
      if (peers[id]) reasons.push([peers[id], "兴趣相近的学习者也在学"]);
      const [match] = signals
        .filter((s) => s.id !== id)
        .map((s) => {
          const shared = tags[s.id].filter((t) => tags[id].includes(t));
          const overlap =
            shared.length / Math.sqrt(tags[s.id].length * tags[id].length);
          return {
            s,
            score: (s.category === c.category ? 2 : 0) + overlap * 4,
            shared,
          };
        })
        .sort((a, b) => b.score - a.score);
      if (match?.score)
        reasons.push([
          match.score,
          "延伸学习" +
            label[match.s.id] +
            "中的" +
            (match.shared[0] || c.category) +
            "技巧",
        ]);
      if (hot[id]) reasons.push([(3 * hot[id]) / peak, "有人在看这门课的笔记"]);
      if (prefs && duration[id] <= prefs.minutes)
        reasons.push([2, "适合每天 " + prefs.minutes + " 分钟"]);
      const basic = duration[id] <= 5;
      if (prefs?.level === "有基础" ? !basic : basic)
        reasons.push([1, basic ? "适合初次尝试" : "适合进阶练习"]);
      const points = reasons.reduce((sum, r) => sum + r[0], 0);
      return {
        c,
        points,
        wrong,
        p,
        why:
          reasons
            .sort((a, b) => b[0] - a[0])
            .slice(0, 2)
            .map((r) => r[1])
            .join(" · ") || "试试新的学习方向",
      };
    })
    .sort((a, b) => b.points - a.points);
}

function Tree({
  c,
  shelf,
  wrong,
}: {
  c: Course;
  shelf: Shelf;
  wrong: boolean;
}) {
  const state = shelf[c.id] || {};
  const nodes = [...c.lessons.map((l) => l[0]), "课后自测"];
  const complete = nodes.map((_, i) =>
    i === 3 ? !!state.passed : !!state.done?.includes(i),
  );
  const next = complete.findIndex((done) => !done);
  const [manuallySelected, select] = useState<number>();
  const selected = manuallySelected ?? (wrong || next < 0 ? 3 : next);
  const needs = (selected === 3 ? [0, 1, 2] : selected ? [0] : []).filter(
    (i) => !complete[i],
  );
  const ready = complete.every(Boolean);
  const links = [
    [0, 1, "M240 325 Q220 220 107 200"],
    [0, 2, "M240 325 Q260 220 373 200"],
    [1, 3, "M107 200 Q100 81 240 67"],
    [2, 3, "M373 200 Q374 81 240 67"],
  ] as const;
  return (
    <section className="treePanel" aria-label="课程知识树">
      <div className="arbor">
        <svg viewBox="0 0 480 400" fill="none" aria-hidden="true">
          <path
            d="M154 388Q235 384 230 320Q240 226 175 132Q241 191 242 253Q260 164 323 110Q227 245 252 350Q253 377 332 389Q238 375 154 388Z"
            fill="#498367"
            opacity=".76"
          />
          {links.map(([a, b, d]) => (
            <path
              key={d}
              d={d}
              stroke={complete[a] ? "#498367" : "#9db7a4"}
              strokeWidth={complete[a] ? 6 : 3}
              strokeDasharray={complete[a] ? "" : "5 6"}
              strokeLinecap="round"
            />
          ))}
          {[
            [206, 186, 206],
            [267, 183, -59],
            [238, 260, 142],
            [280, 244, -5],
            [150, 216, 174],
            [352, 129, -28],
            [107, 163, -134],
            [256, 335, -22],
            [221, 369, 194],
            [268, 372, 2],
          ].map(([x, y, r], i) => (
            <g
              key={i}
              transform={"translate(" + x + " " + y + ") rotate(" + r + ")"}
            >
              <path
                d="M0 0Q9-30 54-16Q37 13 0 0"
                fill={i % 2 ? "#86a850" : "#358566"}
                opacity={complete[i % 4] ? 1 : 0.38}
              />
              <path d="M0 0L43-13" stroke="#fffbd3" />
            </g>
          ))}
          {ready &&
            [
              [152, 113],
              [304, 114],
              [298, 266],
              [178, 276],
              [235, 163],
            ].map(([x, y], i) => (
              <g key={i} transform={"translate(" + x + " " + y + ")"}>
                <g className="bloom">
                  {[0, 72, 144, 216, 288].map((r) => (
                    <ellipse
                      key={r}
                      rx="6"
                      ry="10"
                      cy="-9"
                      fill={i % 2 ? "#e5653c" : "#ef9745"}
                      transform={"rotate(" + r + ")"}
                    />
                  ))}
                  <circle r="6" fill="#ffe47c" />
                </g>
              </g>
            ))}
        </svg>
        {nodes.map((name, i) => (
          <button
            key={name}
            style={{
              left: [50, 23, 77, 50][i] + "%",
              top: [81, 50, 50, 17][i] + "%",
            }}
            aria-pressed={i === selected}
            data-done={complete[i]}
            onClick={() => select(i)}
          >
            {complete[i] ? <Check /> : <span>0{i + 1}</span>}
            {i === 3 && wrong ? "待订正" : name}
          </button>
        ))}
      </div>
      <div className="treeInspect" aria-live="polite">
        <small>
          {ready ? <Flower2 /> : <Sprout />}
          {complete.filter(Boolean).length} / 4 ·{" "}
          {ready ? "已开花" : "完成课程，让知识树开花"}
        </small>
        <h2>{nodes[selected]}</h2>
        <p>{selected === 3 ? c.quiz[0] : c.lessons[selected][1]}</p>
        <strong>
          {needs.length
            ? "建议先学"
            : selected === 0
              ? "基础节点"
              : "前置小节已完成"}
        </strong>
        {needs.map((i) => (
          <button className="needLesson" key={i} onClick={() => select(i)}>
            {nodes[i]} <ArrowRight />
          </button>
        ))}
        {selected === 3 && !needs.length && !complete[3] && (
          <p>通过自测，完成这门课。</p>
        )}
        <a className="primary" href={"#course/" + c.id + "/" + selected}>
          {selected === 3
            ? wrong
              ? "订正错题"
              : "开始自测"
            : complete[selected]
              ? "回顾本节"
              : "学习本节"}
          <ArrowRight />
        </a>
      </div>
    </section>
  );
}

export function Garden({
  externalDone,
  hub,
  shelf,
  progress,
  id,
}: {
  hub: Hub;
  shelf: Shelf;
  progress: (c: Course) => number;
  id: string;
  externalDone: ReadonlySet<string>;
}) {
  const [hot, heat] = useState<Scores>({}),
    [peers, similar] = useState<Scores>({});
  const [seen, update] = useState(() => recent(hub.user));
  useEffect(() => {
    let active = true;
    community<Scores>("note-traffic")
      .then((v) => active && heat(v))
      .catch(() => {});
    if (hub.user)
      community<Scores>("progress/neighbors")
        .then((v) => active && similar(v))
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [hub.user]);
  const all = ranked(hub, shelf, progress, hot, peers, seen);
  const available = all.filter((s) => s.p < 100 || s.wrong);
  const choices = (available.length ? available : all).slice(0, 3);
  const c = courses.find((c) => c.id === id) || choices[0].c;
  useEffect(() => {
    if (!id) return;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(".garden .treePanel")
        ?.previousElementSibling?.scrollIntoView({ block: "start" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [id]);
  const change = (id: string) => {
    location.hash = "garden/" + id;
  };
  return (
    <div className="cm garden">
      <Meadow labels={label} {...{ hub, shelf, progress, externalDone }} />
      <div className="cmSpread">
        <h2>{available.length ? "为你推荐" : "温故知新"}</h2>
        <span>
          已学完 {all.filter((s) => s.p === 100).length} / {all.length}{" "}
          门　·　待订正 {all.filter((s) => s.wrong).length} 门
        </span>
      </div>
      <div className="sprigs">
        {choices.map(({ c: course, why }) => (
          <a key={course.id} href={"#course/" + course.id}>
            <Cover id={course.id} />
            <div>
              <small>
                {course.category}　·　每节约 {duration[course.id]} 分钟
              </small>
              <h3>{course.title}</h3>
              <p>{why}</p>
            </div>
          </a>
        ))}
      </div>
      <details className="explain">
        <summary>推荐依据</summary>
        <p>
          综合学习目标、错题、进度、收藏、相似课程、笔记热度和最近浏览。学习时长为建议值。至少三位兴趣相近的学习者选择同一门新课时，会参考他们的选择。没有记录时优先推荐简短入门课。
        </p>
        {seen.length > 0 && (
          <button
            onClick={() => {
              try {
                localStorage.removeItem(storage(hub.user));
                update([]);
              } catch {
                hub.warn("无法清除本机记录");
              }
            }}
          >
            清除本机最近浏览
          </button>
        )}
      </details>
      <div className="cmSpread">
        <h2>
          <Leaf /> 知识树
        </h2>
        <select
          aria-label="选择知识树课程"
          value={c.id}
          onChange={(e) => change(e.target.value)}
        >
          {courses.map((course) => (
            <option value={course.id} key={course.id}>
              {course.title}
            </option>
          ))}
        </select>
      </div>
      <Tree
        key={c.id}
        c={c}
        shelf={shelf}
        wrong={!!hub.me.wrong?.["course/" + c.id]}
      />
      <Stars
        key={"sky-" + c.id}
        course={c}
        progress={progress}
        tags={tags}
        labels={label}
      />
    </div>
  );
}
