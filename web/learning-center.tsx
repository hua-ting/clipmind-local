import { useState, useEffect } from "react";
import { milestones, studied as active } from "./growth";
import { Mentor } from "./mentor";
import { courses, type Course } from "./courses";
import { categories } from "./course-categories";
import {
  courseLink,
  dayKey,
  score,
  promptLogin,
  type Hub,
  type Prefs,
} from "./hub";
import { community } from "./community-api";
import { PackTile } from "./packs";
import { Login } from "./pack-maker";
import type { ReviewDeck } from "./knowledge-cards";

type Progress = (course: Course) => number;
type Route = {
  id: string;
  title: string;
  category: string;
  description: string;
  owner: string;
};
function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
}
const names = ["一", "二", "三", "四", "五", "六", "日"];
const count = (obj?: object) => Object.keys(obj || {}).length;
export function dueCards(hub: Hub, deck: ReviewDeck) {
  const now = Date.now();
  return {
    pack: hub.reviewItems.filter((c) => c.record.due <= now).length,
    regular: Object.values(deck).filter((r) => r.due <= now).length,
  };
}
function interpret(goal: string, p: Prefs) {
  const category = [
    [/摄影|拍摄|拍照|剪辑|短片|拍视频/, "摄影剪辑"],
    [/英语|口语|语言|听力/, "语言学习"],
    [/办公|excel|ppt|表格|汇报/i, "办公技能"],
    [/设计|绘画|配色|海报/, "设计创作"],
    [/学习方法|记忆|复习|读书|错题|专注/, "学习方法"],
    [/生活|收纳|行李|旅行清单|衣柜|周末|便当/, "生活技能"],
  ] as const;
  const hit = category.find(([rule]) => rule.test(goal));
  const minutes = goal.match(/(\d+)\s*分钟/),
    weeks = goal.match(/(\d+)\s*周/);
  const duration = weeks
    ? +weeks[1]
    : /一个月|1个月|一月|四周/.test(goal)
      ? 4
      : /两周|二周/.test(goal)
        ? 2
        : p.weeks;
  return {
    ...p,
    category: hit?.[1] || p.category,
    minutes: minutes
      ? Math.max(5, Math.min(240, +minutes[1]))
      : /半小时/.test(goal)
        ? 30
        : p.minutes,
    weeks: Math.max(1, Math.min(12, duration)),
    level: /零基础|新手|初学/.test(goal)
      ? "零基础"
      : /进阶|提高/.test(goal)
        ? "有基础"
        : p.level,
    format: /视频/.test(goal)
      ? "视频"
      : /图文|阅读/.test(goal)
        ? "图文"
        : p.format,
  };
}
const defaults: Prefs = {
  goal: "",
  category: "摄影剪辑",
  level: "零基础",
  format: "不限",
  minutes: 20,
  weeks: 4,
  start: dayKey(),
};
function matches(text: string, goal: string) {
  const lower = text.toLowerCase();
  return [
    ...new Set(
      goal
        .toLowerCase()
        .replace(
          /一个月|一周|零基础|初学者|每天|分钟|小时|一个|学会|学习|基础|视频|新手|希望|想要|我想|图文|课程|入门|进阶/g,
          " ",
        )
        .match(/[a-z]+|[\u4e00-\u9fa5]{2,}/g)
        ?.flatMap((w) =>
          /^[a-z]+$/.test(w)
            ? [w]
            : Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)),
        ) ?? [],
    ),
  ].filter((w) => lower.includes(w)).length;
}
export function recommend(
  hub: Hub,
  p: Prefs,
  progress: Progress,
  externalDone: ReadonlySet<string>,
) {
  const ranked = hub.sources
    .map((c) => {
      const built = courses.find((x) => x.id === c.id);
      const done = built
        ? progress(built) === 100
        : externalDone.has(c.id.slice(9));
      const text = c.title + " " + (built?.goal || "");
      const hit = matches(text, p.goal);
      const points =
        (p.category === c.category ? 8 : 0) +
        hit * 3 +
        (p.format === "视频" && c.url
          ? 3
          : p.format === "图文" && built
            ? 3
            : 0) +
        (p.level === "零基础"
          ? /入门|初学|第一课|基础/.test(c.title)
            ? 2
            : 0
          : /实战|进阶|项目/.test(c.title)
            ? 3
            : 0) +
        (built && progress(built) > 0 && !done ? 4 : 0);
      return { ...c, done, hit, points };
    })
    .filter((c) => c.category === p.category || c.hit >= 2)
    .sort((a, b) => b.points - a.points);
  return ranked;
}
export function Planner({
  hub,
  progress,
  externalDone,
}: {
  hub: Hub;
  progress: Progress;
  externalDone: ReadonlySet<string>;
}) {
  const [p, edit] = useState<Prefs>(
    hub.me.prefs ?? { ...defaults, start: dayKey() },
  );
  const [routes, set] = useState<Route[]>([]);
  const [status, message] = useState("");
  const [saving, lock] = useState(false);
  useEffect(() => {
    let active = true;
    community<Route[]>("learning-routes/plaza")
      .then((r) => {
        if (active) set(r);
      })
      .catch(() => message("暂时无法获取社区路线。"));
    return () => {
      active = false;
    };
  }, []);
  const ranked = recommend(hub, p, progress, externalDone);
  const pending = ranked
    .filter((c) => !c.done)
    .slice(0, Math.min(20, p.weeks * Math.max(1, Math.floor(p.minutes / 15))));
  const hits = routes
    .filter(
      (r) =>
        r.category === p.category ||
        matches(r.title + " " + r.description, p.goal),
    )
    .slice(0, 3);
  const packs = hub.packs
    .filter((x) => x.live && ranked.some((c) => c.id === x.course))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3);
  const valid =
    !!p.goal.trim() &&
    p.minutes >= 5 &&
    p.minutes <= 240 &&
    p.weeks >= 1 &&
    p.weeks <= 12 &&
    Number.isInteger(p.minutes) &&
    Number.isInteger(p.weeks);
  const week = Math.max(
    0,
    Math.min(
      p.weeks - 1,
      Math.floor((Date.parse(dayKey()) - Date.parse(p.start)) / 604800000),
    ),
  );
  const weeks = Math.max(1, Math.min(12, Math.floor(p.weeks) || 1));
  async function save(route: boolean) {
    if (!hub.user) {
      promptLogin();
      return;
    }
    lock(true);
    try {
      const result = await hub.change("prefs", p);
      if (!result) return;
      if (!route) {
        message("计划已保存，今日学习将根据进度更新。");
        return;
      }
      const r = await community<{ id: string }>("learning-routes", "POST", {
        title: p.goal.slice(0, 80),
        description: p.weeks + " 周 · 每天 " + p.minutes + " 分钟 · " + p.level,
        category: p.category,
        shared: false,
        listed: false,
        username: hub.user,
        steps: pending.map((c) =>
          c.url
            ? { kind: "recommendation", id: c.id.slice(9) }
            : { kind: "course", id: c.id },
        ),
      });
      location.hash = "custom-route/" + r.id;
    } catch (e) {
      message(e instanceof Error ? e.message : "保存失败");
    } finally {
      lock(false);
    }
  }
  return (
    <div className="cm">
      <a href="#today">← 今日学习</a>
      <h1>定制学习计划</h1>
      <div className="cmPanel">
        <label>
          你想学会什么？
          <textarea
            maxLength={200}
            value={p.goal}
            placeholder="比如，零基础学习手机摄影，每天 20 分钟，一个月后能拍好旅行照片"
            onChange={(e) => edit({ ...p, goal: e.target.value })}
          />
        </label>
        <button
          onClick={() => {
            edit(interpret(p.goal, p));
            message("已按目标关键词匹配设置，可以继续调整。");
          }}
        >
          从目标提取偏好
        </button>
        <div className="cmFields">
          {(
            [
              ["category", "方向", categories],
              ["level", "当前基础", ["零基础", "有基础"]],
              ["format", "偏好的材料", ["不限", "图文", "视频"]],
            ] as const
          ).map(([k, t, items]) => (
            <label key={k}>
              {t}
              <select
                value={p[k]}
                onChange={(e) => edit({ ...p, [k]: e.target.value })}
              >
                {items.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            每天分钟数
            <input
              type="number"
              min={5}
              max={240}
              value={p.minutes || ""}
              onChange={(e) => edit({ ...p, minutes: +e.target.value })}
            />
          </label>
          <label>
            计划周数
            <input
              type="number"
              min={1}
              max={12}
              value={p.weeks || ""}
              onChange={(e) => edit({ ...p, weeks: +e.target.value })}
            />
          </label>
          <label>
            起始日期
            <input
              type="date"
              value={p.start}
              onChange={(e) =>
                edit({ ...p, start: e.target.value || dayKey() })
              }
            />
          </label>
        </div>
      </div>
      <div className="cmSpread">
        <h2>每周安排</h2>
        <small>根据目标、形式与已完成课程调整 · 无需调用模型</small>
      </div>
      {!pending.length && (
        <p>
          {ranked.length
            ? "匹配课程已全部学完，可回顾或更换目标。"
            : "还没有匹配课程。请换个方向或添加社区推荐。"}
        </p>
      )}
      <div className="cmGrid">
        {Array.from({ length: weeks }, (_, i) => {
          const n = Math.max(1, weeks - week);
          const group = pending.filter(
            (_, j) => Math.floor((j * n) / pending.length) === i - week,
          );
          const c = group[0];
          const item = courses.find((b) => b.id === c?.id);
          return (
            <article className="cmTile" key={i}>
              <small>
                第 {i + 1} 周 {i === week ? "· 本周" : ""}
              </small>
              {i < week ? (
                <p>本周已结束，未完成的课程顺延。</p>
              ) : group.length ? (
                <>
                  {group.map((c) => (
                    <a href={courseLink(c.id)} key={c.id}>
                      {c.title} ↗
                    </a>
                  ))}
                  <p>
                    {item?.lessons[p.level === "零基础" ? 0 : 2][3] ||
                      "完成课程中的一项练习，记录自己的做法。"}
                  </p>
                </>
              ) : (
                <>
                  <h3>回顾与实践</h3>
                  <p>整理本阶段错题，完成一份与目标有关的作品。</p>
                  <a href="#portfolio">记录作品 →</a>
                </>
              )}
            </article>
          );
        })}
      </div>
      <div className="cmActions">
        <button
          className="primary"
          disabled={saving || !valid}
          onClick={() => save(false)}
        >
          保存计划
        </button>
        <button
          disabled={saving || !valid || !pending.length}
          onClick={() => save(true)}
        >
          另存为私人路线
        </button>
      </div>
      <p role="status">{status}</p>
      {!!hits.length && (
        <>
          <h2>匹配的社区路线</h2>
          {hits.map((r) => (
            <a className="cmLine" key={r.id} href={"#custom-route/" + r.id}>
              {r.title} · {r.owner} →
            </a>
          ))}
        </>
      )}
      {!!packs.length && (
        <>
          <h2>配套学习包</h2>
          <div className="cmGrid">
            {packs.map((p) => (
              <PackTile key={p.id} pack={p} hub={hub} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
export function Today({
  hub,
  deck,
  progress,
  resume,
  study,
  externalDone,
}: {
  hub: Hub;
  deck: ReviewDeck;
  progress: Progress;
  resume: Course[];
  study: (c: Course) => void;
  externalDone: ReadonlySet<string>;
}) {
  const [offset, move] = useState(0);
  if (!hub.user)
    return (
      <div className="cm">
        <div className="cmHero">
          <h1>{resume[0] ? "接着上次的进度学" : "今天想学点什么？"}</h1>
          <p>{resume[0]?.title || "先试一门免费课，看看自己喜欢什么。"}</p>
          {resume[0] ? (
            <button className="primary" onClick={() => study(resume[0])}>
              继续学习
            </button>
          ) : (
            <a className="primary" href="#starter">
              免费试学
            </a>
          )}
        </div>
        <Login />
      </div>
    );
  const me = hub.me,
    days = me.days || {},
    today = days[dayKey()] || {};
  const { streak } = milestones(days);
  const seven = Array.from({ length: 7 }, (_, i) => days[daysAgo(6 - i)] || {});
  const minutes = (s: number) =>
    s >= 60 ? Math.floor(s / 60) + " 分钟" : s + " 秒";
  const now = new Date(),
    month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const total = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const due = dueCards(hub, deck);
  const joined = hub.packs.filter((p) => p.live && p.joined);
  const nextPack = joined.find((p) =>
    p.content?.chapters.some(
      (c, i) => !me.completed?.["pack/" + p.id + "/" + p.version + "/" + i],
    ),
  );
  const suggested =
    me.prefs &&
    recommend(hub, me.prefs, progress, externalDone).find((c) => !c.done);
  const next = resume[0] || courses.find((c) => c.id === suggested?.id);
  const goal = me.prefs?.minutes ?? 20;
  const mistake = currentMistakes(hub)[0];
  const focus = mistake
    ? {
        title: "先订正一道错题",
        detail: mistake.question,
        answer: mistake.answer,
        link: mistake.url,
      }
    : due.pack + due.regular
      ? {
          title: "先回忆，再看答案",
          detail:
            "有 " +
            (due.pack + due.regular) +
            " 张卡片到期，先用自己的话回答第一张。",
          link: due.pack ? "#practice" : "#review",
        }
      : next
        ? {
            title: "今天练习 · " + next.title,
            detail: next.goal,
            link: "#course/" + next.id,
          }
        : nextPack
          ? {
              title: "接着学这份学习包",
              detail: nextPack.content!.title,
              link: "#pack/" + nextPack.id,
            }
          : suggested
            ? {
                title: "从计划开始",
                detail: suggested.title,
                link: courseLink(suggested.id),
              }
            : {
                title: "确定今天的小目标",
                detail: "按可用时间选一门短课。",
                link: me.prefs ? "#garden" : "#plan",
              };
  const labels = [
    ["完成一节课程", count(today.lessons), "#discover"],
    ["回忆一张知识卡片", today.reviews, due.pack ? "#practice" : "#review"],
    [
      "完成一次自测",
      today.quizzes,
      next
        ? "#course/" + next.id + "/" + next.lessons.length
        : nextPack
          ? "#pack/" + nextPack.id
          : "#discover",
    ],
  ] as const;
  return (
    <div className="cm">
      <div className="cmHero">
        <small>
          {dayKey()}　/　连续学习 {streak} 天
        </small>
        <h1>今日学习</h1>
        <p>{me.prefs?.goal || "先学一小节，再给自己一次回忆的机会。"}</p>
        <div className="cmSpread">
          <b>
            {minutes(today.seconds || 0)} / 每天 {goal} 分钟
          </b>
          <a href="#plan">{me.prefs ? "调整学习计划" : "设置学习目标"} →</a>
        </div>
        <progress
          value={today.seconds || 0}
          max={goal * 60}
          aria-label="今日目标进度"
        />
      </div>
      <a className="cmLine" href="#garden">
        <span>查看我的花园、徽章与月度报告</span>
        <span>知识花园 →</span>
      </a>
      <Mentor hub={hub} week={seven} focus={focus} />
      <div className="cmColumns">
        <div className="cmPanel">
          <h2>接着上次学</h2>
          {next && (
            <>
              <h3>{next.title}</h3>
              <progress value={progress(next)} max={100} />
              <button className="primary" onClick={() => study(next)}>
                {progress(next) > 0 ? "继续学习" : "开始学习"} ·{" "}
                {progress(next)}%
              </button>
            </>
          )}
          {suggested && suggested.id !== next?.id && (
            <a href={courseLink(suggested.id)}>
              计划推荐 · {suggested.title} →
            </a>
          )}
          {nextPack && (
            <a href={"#pack/" + nextPack.id}>
              学习包 · {nextPack.content?.title} →
            </a>
          )}
          {!next && !nextPack && !suggested && (
            <a href="#discover">挑选一门免费短课 →</a>
          )}
          <a href="#my-routes">从我的学习路线继续 →</a>
        </div>
        <div className="cmPanel">
          <h2>今天的三个小任务</h2>
          {labels.map(([title, n, url]) => (
            <a className="cmLine" key={title} href={url}>
              {n ? "✓" : "○"}　{title}
              <span>{n ? "已完成" : "去完成 →"}</span>
            </a>
          ))}
        </div>
      </div>
      <div className="cmActions">
        <a href="#review">短课待复习 {due.regular}</a>
        <a href="#practice">
          学习包与问答待复习 {due.pack} · 错题 {currentMistakes(hub).length}
        </a>
        <a href="#portfolio">我的成果</a>
        <a href="#updates">关注动态 {hub.notices.length}</a>
      </div>
      <div className="cmColumns">
        <div className="cmPanel">
          <div className="cmSpread">
            <button onClick={() => move(offset - 1)}>上月</button>
            <h2>
              {month.getFullYear()} 年 {month.getMonth() + 1} 月
            </h2>
            <button disabled={!offset} onClick={() => move(offset + 1)}>
              下月
            </button>
          </div>
          <div className="cmCalendar">
            {names.map((s) => (
              <small key={s}>{s}</small>
            ))}
            {Array.from({ length: total }, (_, i) => {
              const d = dayKey(
                new Date(month.getFullYear(), month.getMonth(), i + 1),
              );
              return (
                <span
                  key={d}
                  style={
                    i === 0
                      ? { gridColumnStart: ((month.getDay() + 6) % 7) + 1 }
                      : undefined
                  }
                  className={active(days[d]) ? "studied" : ""}
                  aria-current={d === dayKey() ? "date" : undefined}
                  title={
                    d +
                    " · " +
                    minutes(days[d]?.seconds || 0) +
                    " · " +
                    count(days[d]?.lessons) +
                    " 节"
                  }
                >
                  {i + 1}
                </span>
              );
            })}
          </div>
          <small>绿色表示当天有学习活动。</small>
        </div>
        <div className="cmPanel">
          <h2>近七天学习报告</h2>
          <h3>
            {minutes(seven.reduce((n, v) => n + (v.seconds || 0), 0))} · 学习{" "}
            {seven.filter(active).length} 天
          </h3>
          <div className="cmBars">
            {seven.map((v, i) => (
              <div key={i}>
                <small>{Math.round((v.seconds || 0) / 60)}m</small>
                <i
                  style={{
                    height: Math.max(
                      3,
                      ((v.seconds || 0) /
                        Math.max(60, ...seven.map((d) => d.seconds || 0))) *
                        84,
                    ),
                  }}
                />
                <small>{daysAgo(6 - i).slice(5)}</small>
              </div>
            ))}
          </div>
          <p>
            完成 {seven.reduce((n, v) => n + count(v.lessons), 0)} 节 · 复习{" "}
            {seven.reduce((n, v) => n + (v.reviews || 0), 0)} 次 · 自测{" "}
            {seven.reduce((n, v) => n + (v.quizzes || 0), 0)} 次，错{" "}
            {seven.reduce((n, v) => n + (v.misses || 0), 0)} 次
          </p>
          <small>
            统计登录后的站内阅读和练习。切到后台或两分钟没有操作会暂停计时。
          </small>
        </div>
      </div>
      <h2>已加入的学习包</h2>
      <div className="cmGrid">
        {joined.map((p) => (
          <PackTile key={p.id} pack={p} hub={hub} />
        ))}
      </div>
      {!joined.length && (
        <a className="cmLine" href="#packs">
          发现社区学习包 →
        </a>
      )}
    </div>
  );
}

export function currentMistakes(hub: Hub) {
  return Object.keys(hub.me.wrong || {}).flatMap((key) => {
    const [type, id, ver, index] = key.split("/");
    if (type === "course") {
      const c = courses.find((c) => c.id === id);
      return c
        ? [
            {
              key,
              question: c.quiz[0],
              answer: c.quiz[1][c.quiz[2]] + " · " + c.quiz[3],
              url: "#course/" + c.id + "/" + c.lessons.length,
            },
          ]
        : [];
    }
    const pack = hub.packs.find(
      (p) => p.id === id && p.live && p.joined && p.version === +ver,
    );
    const part = pack?.content?.chapters[+index];
    return part
      ? [
          {
            key,
            question: part.quiz,
            answer: part.solution,
            url: "#pack/" + id,
          },
        ]
      : [];
  });
}

export function Practice({ hub }: { hub: Hub }) {
  const [show, reveal] = useState("");
  const [busy, set] = useState(false);
  const cards = [...hub.reviewItems].sort(
    (a, b) => a.record.due - b.record.due,
  );
  const next = cards.find((v) => v.record.due <= Date.now());
  const wrong = currentMistakes(hub);
  if (!hub.user) return <Login />;
  return (
    <div className="cm cmReading">
      <a href="#today">← 今日学习</a>
      <h1>复习与错题</h1>
      <a href="#review">站内短课知识卡片 →</a>
      <div className="cmPanel">
        <h2>
          学习包与问答卡片 ·{" "}
          {cards.filter((c) => c.record.due <= Date.now()).length} 张到期
        </h2>
        {next ? (
          <>
            <small>{next.title}</small>
            <h3>{next.question}</h3>
            {show !== next.key ? (
              <button onClick={() => reveal(next.key)}>翻开答案</button>
            ) : (
              <>
                <p className="qaAnswer">{next.answer}</p>
                <div className="cmActions">
                  {[false, true].map((ok) => (
                    <button
                      key={String(ok)}
                      disabled={busy}
                      onClick={async () => {
                        set(true);
                        await hub.event("review", next.key, ok);
                        set(false);
                        reveal("");
                      }}
                    >
                      {ok ? "记住了" : "再练一次"}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <p>暂时没有到期的学习包或问答卡片。</p>
        )}
        {cards.map((c) => (
          <a className="cmLine" href={c.link} key={c.key}>
            {c.question}
            <small>
              {c.record.due <= Date.now()
                ? "待复习"
                : new Date(c.record.due).toLocaleString("zh-CN")}
            </small>
          </a>
        ))}
      </div>
      <h2>错题本 · {wrong.length}</h2>
      {!wrong.length && <p>当前可学的课程中还没有待订正的错题。</p>}
      {wrong.map((w) => (
        <div className="cmPanel" key={w.key}>
          <h3>{w.question}</h3>
          <a href={w.url}>回原课再试 →</a>
          <details>
            <summary>核对答案</summary>
            <p>{w.answer}</p>
            <button onClick={() => hub.event("quiz", w.key, true)}>
              已订正，移出错题本
            </button>
          </details>
        </div>
      ))}
    </div>
  );
}

export function Updates({ hub }: { hub: Hub }) {
  if (!hub.user) return <Login />;
  const following = Object.keys(hub.me.following || {});
  const list = hub.packs
    .filter(
      (p) =>
        p.live &&
        !p.own &&
        (following.includes(p.owner) || p.saved || p.joined),
    )
    .sort((a, b) => b.updated - a.updated);
  return (
    <div className="cm">
      <div className="cmSpread">
        <h1>关注动态</h1>
        <button
          disabled={!hub.notices.length}
          onClick={() => hub.change("seen")}
        >
          全部标为已读
        </button>
      </div>
      <p>来自关注的贡献者，以及已收藏或加入的学习包。</p>
      <div className="cmActions">
        {following.map((n) => (
          <a key={n} href={"#contributor/" + n}>
            @{n}
          </a>
        ))}
      </div>
      {list.map((p) => (
        <a key={p.id} href={"#pack/" + p.id} className="cmLine">
          {hub.notices.includes(p) ? "● " : ""}
          {p.owner} · {p.content?.title}　v{p.version}
          <small>{new Date(p.updated).toLocaleDateString()}</small>
        </a>
      ))}
      {!list.length && (
        <a className="cmLine" href="#packs">
          去学习包广场发现贡献者 →
        </a>
      )}
    </div>
  );
}
