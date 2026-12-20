import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Flower2,
  Leaf,
  Sprout,
  Star,
  Award,
  Trees,
  Sun,
  Pause,
  Play,
} from "lucide-react";
import { community } from "./community-api";
import { dayKey, promptLogin, type Hub, type Day } from "./hub";
import { courses, type Course } from "./courses";
import { learningRoutes } from "./learning-routes";
import { routeProgress, type RouteCourse } from "./route-progress";
import type { Shelf } from "./platform";
import { durationText, milestones, reportFor } from "./growth";
import { Poster } from "./mentor";
import "./meadow.css";

function Almanac({ days }: { days: Record<string, Day> }) {
  const [yearly, setYear] = useState(false),
    [offset, move] = useState(0);
  const now = new Date();
  const date = new Date(
    now.getFullYear() + (yearly ? offset : 0),
    yearly ? 0 : now.getMonth() + offset,
    1,
  );
  const label =
    date.getFullYear() +
    " 年" +
    (yearly ? "" : " " + (date.getMonth() + 1) + " 月");
  const stats = reportFor(days, date, yearly);
  return (
    <section className="almanac" aria-label="学习报告">
      <header>
        <div className="gardenTabs">
          {["月度报告", "年度回顾"].map((t, i) => (
            <button
              key={t}
              aria-pressed={yearly === !!i}
              onClick={() => {
                setYear(!!i);
                move(0);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="turnDate">
          <button
            aria-label={yearly ? "上一年" : "上个月"}
            disabled={offset <= (yearly ? -50 : -600)}
            onClick={() => move(offset - 1)}
          >
            <ChevronLeft />
          </button>
          <strong aria-live="polite">{label}</strong>
          <button
            aria-label={yearly ? "下一年" : "下个月"}
            disabled={!offset}
            onClick={() => move(offset + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </header>
      {stats.count ? (
        <>
          <dl>
            {[
              ["学习天数", stats.count + " 天"],
              ["学习时长", durationText(stats.seconds)],
              ["完成小节", stats.lessons + " 节次"],
              ["复习", stats.reviews + " 次"],
              [
                "自测答对",
                stats.quizzes - stats.misses + " / " + stats.quizzes,
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div
            className="growthChart"
            role="img"
            aria-label={
              yearly
                ? stats.buckets
                    .map((n, i) => i + 1 + " 月学了 " + n + " 天")
                    .join("，")
                : "学习日期 " +
                  stats.buckets.flatMap((n, i) => (n ? [i + 1] : [])).join("、")
            }
          >
            {stats.buckets.map((value, i) => (
              <div
                key={i}
                title={
                  yearly
                    ? i + 1 + " 月 · " + value + " 天"
                    : i + 1 + " 日" + (value ? " · 已学习" : "")
                }
              >
                <i
                  style={{
                    height: value
                      ? yearly
                        ? Math.max(
                            12,
                            (60 * value) / Math.max(...stats.buckets),
                          )
                        : 26
                      : 4,
                    opacity: value ? 1 : 0.2,
                  }}
                />
                {yearly || i === 0 || (i + 1) % 5 === 0 ? i + 1 : " "}
              </div>
            ))}
          </div>
          <footer>
            <small>
              {yearly ? "各月学习天数" : "深色标记为学习日"} ·
              同一小节每天最多计一次
            </small>
            <Poster
              period={label}
              days={stats.count}
              completed={stats.lessons}
              reviews={stats.reviews}
            />
          </footer>
        </>
      ) : (
        <p role="status">
          这段时间没有学习记录。休息一下，已获得的花朵依然在。
        </p>
      )}
    </section>
  );
}

function Flora({
  leaves,
  bloom,
  index,
}: {
  leaves: number;
  bloom: boolean;
  index: number;
}) {
  const color = ["#ff8148", "#fff4b0", "#ffbb2a", "#ff9798", "#a4deff"][
    index % 5
  ];
  return (
    <svg viewBox="0 0 88 114" fill="none" aria-hidden="true">
      <ellipse cx="44" cy="105" rx="33" ry="6" fill="#132917" opacity=".46" />
      <path
        fill="#88522f"
        stroke="#ffdd87"
        strokeWidth="2"
        d="M23 104Q37 92 49 96L65 104Q49 107 23 104"
      />
      {leaves || bloom ? (
        <g className="breeze">
          <path
            d={"M44 102 Q38 82 44 " + (bloom ? 28 : 94 - leaves * 17)}
            stroke="#e2ed89"
            strokeWidth="4"
          />
          {Array.from({ length: leaves }, (_, i) => (
            <g
              key={i}
              transform={
                "translate(44 " +
                (95 - i * 17) +
                ") scale(" +
                (i % 2 ? 1 : -1) +
                " 1)"
              }
            >
              <path
                d="M0 0Q2-22 33-23Q30 1 0 0"
                fill={i % 2 ? "#7bc55a" : "#aad641"}
                stroke="#296340"
                strokeWidth="1.4"
              />
              <path d="M0 0L28-20" stroke="#fcf9aa" strokeWidth="1.8" />
            </g>
          ))}
          {bloom && (
            <g transform="translate(44 27)">
              {Array.from({ length: 9 }, (_, j) => (
                <path
                  key={j}
                  fill={color}
                  stroke="#fff3b2"
                  d="M0 0C-30-31 18-36 0 0"
                  transform={"rotate(" + j * 40 + ")"}
                />
              ))}
              <circle r="10" fill="#773a25" stroke="#ffbe35" strokeWidth="4" />
            </g>
          )}
        </g>
      ) : (
        <path
          d="M44 98 Q25 82 50 71 Q56 91 44 98Z"
          fill="#ffd58a"
          stroke="#fffbd7"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}

function Sky({
  season,
  reviews,
  trees,
  works,
}: {
  season: number;
  reviews: number;
  trees: number;
  works: number;
}) {
  return (
    <div aria-hidden="true" className="gardenSky">
      <div className="oilHill" />
      <svg viewBox="0 0 500 300" className="wildlife">
        <g className="flock" stroke="#263f35" strokeWidth="2.2" fill="none">
          <path d="M185 63q9-3 14 5q4-10 17-12M128 76q8-3 12 4q3-8 13-10M208 38q6-2 10 4q4-7 12-9" />
        </g>
        {trees > 0 && (
          <g className="laurel" transform="translate(416 204)">
            <path
              d="M-20 0Q2-12 -6-57L-36-88L-6-70L4-122L8-62L43-93L6-49Q-3-16 21 0Z"
              fill="#63391d"
              stroke="#ffcd70"
              strokeWidth="2"
            />
            {Array.from({ length: 67 }, (_, i) => (
              <ellipse
                key={i}
                cx={Math.sin(i * 2.4) * Math.sqrt(i) * 5.4}
                cy={-100 + Math.cos(i * 2.4) * Math.sqrt(i) * 4.6}
                rx={11 + (i % 6)}
                ry={9 + (i % 4)}
                fill={
                  [
                    "#36673c",
                    "#6c923e",
                    "#e6ac24",
                    "#f8c645",
                    "#ffdd60",
                    "#ffef99",
                  ][
                    Math.max(
                      0,
                      Math.min(
                        5,
                        Math.round(
                          2.4 - 1.7 * Math.cos(i * 2.4) + Math.sin(i * 7) * 1.4,
                        ),
                      ),
                    )
                  ]
                }
              />
            ))}
          </g>
        )}
        {works > 0 && (
          <g transform="translate(73 172)" className="windmill">
            <path d="M-14 45L-6 0H6L14 45Z" fill="#fff6da" />
            <g className="vane">
              {[0, 90, 180, 270].map((a) => (
                <path
                  key={a}
                  d="M0 0L-6 -8L-10 -39H0Z"
                  fill="#ef5627"
                  stroke="#ffe6b1"
                  transform={"rotate(" + a + ")"}
                />
              ))}
            </g>
            <circle r="4" fill="#5b3728" />
          </g>
        )}
        <g className="flutter">
          <g className="wings" stroke="#7b451c" fill="#ffae25">
            <path d="M0 0C-23-25-25-3-12 1C-21 12-8 15 0 0C9 18 17 8 12 2C33-11 10-22 0 0" />
            <path d="M0-4V6" strokeWidth="2" />
          </g>
        </g>
      </svg>
      {Array.from({ length: Math.min(45, 6 + reviews) }, (_, i) => (
        <i
          key={i}
          className="firefly"
          style={{
            left: ((i * 43 + 8) % 98) + "%",
            bottom: ((i * 19) % 41) + 7 + "%",
            animationDelay: -i * 0.33 + "s",
          }}
        />
      ))}
      {season !== 1 &&
        Array.from({ length: 24 }, (_, i) => (
          <i
            key={"fall" + i}
            className="drifting"
            style={{
              left: ((i * 17) % 100) + "%",
              animationDelay: -i * 0.93 + "s",
            }}
          />
        ))}
    </div>
  );
}

type Route = { id: string; title: string; steps: RouteCourse[] };
type Props = {
  labels: Record<string, string>;
  hub: Hub;
  shelf: Shelf;
  progress: (c: Course) => number;
  externalDone: ReadonlySet<string>;
};
const seasons = ["春 · 细雨", "夏 · 晴空", "秋 · 叶落", "冬 · 飘雪"];
export function Meadow({ labels, hub, shelf, progress, externalDone }: Props) {
  const [season, select] = useState(() =>
    Math.floor(((new Date().getMonth() + 10) % 12) / 3),
  );
  const [paused, pause] = useState(false);
  const [offset, slide] = useState(0);
  const [routes, receive] = useState<Route[] | null>([]);
  const [view, setView] = useState("");
  const { user, me } = hub;
  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all(
      ["learning-routes", "learning-routes/saved"].map((path) =>
        community<Route[]>(path),
      ),
    )
      .then((values) => {
        if (active) receive(values.flat());
      })
      .catch(() => {
        if (active) receive(null);
      });
    return () => {
      active = false;
    };
  }, [user]);
  const planted = courses
    .filter((c) => shelf[c.id]?.updated || progress(c) > 0)
    .sort((a, b) => (shelf[b.id]?.updated || 0) - (shelf[a.id]?.updated || 0));
  const start = offset >= planted.length ? 0 : offset;
  const flowers = planted.filter((c) => progress(c) === 100);
  const leaves = planted.reduce(
    (n, c) => n + (shelf[c.id].done?.length || 0),
    0,
  );
  const works = Object.keys(me.works || {}).length;
  const reached = learningRoutes
    .filter((r) => r.steps.every((step) => progress(step.course) === 100))
    .map((r) => ({ title: r.title, href: "#routes/" + r.id }));
  const { summarize } = routeProgress(progress, externalDone);
  for (const r of routes || []) {
    const { finished, total } = summarize(r.steps);
    if (total && finished === total && total === r.steps.length)
      reached.push({ title: r.title, href: "#custom-route/" + r.id });
  }
  const days = me.days || {};
  const { reviews, best, streak } = milestones(days);
  const learned = days[dayKey()]?.seconds || 0;
  const goal = me.prefs?.minutes || 20;
  const badges = [
    {
      name: "初遇",
      icon: Sprout,
      have: planted.length,
      rule: "开始一门短课，种下种子",
    },
    {
      name: "抽新叶",
      icon: Leaf,
      have: leaves,
      rule: "每完成一个小节，长出一片叶",
    },
    {
      name: "繁花",
      icon: Flower2,
      have: flowers.length,
      rule: "学完短课并通过自测，让花盛开",
    },
    {
      name: "金桂",
      icon: Trees,
      have: reached.length,
      rule: "完成一条完整路线，种下金桂",
    },
    {
      name: "拾光",
      icon: Star,
      have: reviews,
      rule: "复习卡片，让萤火虫聚在草地",
    },
    {
      name: "造风者",
      icon: Sun,
      have: works,
      rule: "保存一份实践作品，点亮风车",
    },
    {
      name: "常青",
      icon: Award,
      have: best >= 3 ? best : 0,
      rule: "连续学习三天，解锁常青徽章",
    },
  ];
  const earned = badges.filter((b) => b.have).length;
  return (
    <section className="meadow" aria-label="花园全景">
      <div className="gardenWindow" data-season={season} data-paused={paused}>
        <Sky {...{ season, reviews, trees: reached.length, works }} />
        <div className="climate">
          <button
            aria-label="切换季节"
            title="预览下个季节"
            onClick={() => select((season + 1) % 4)}
          >
            <Sun />
            <span aria-live="polite">{seasons[season]}</span>
          </button>
          <button
            aria-label={paused ? "继续花园动画" : "暂停花园动画"}
            onClick={() => pause(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        </div>
        <div className="gardenCopy">
          <small>
            {user
              ? "连续学习 " + streak + " 天　/　最长 " + best + " 天"
              : "在这台设备上生长"}
          </small>
          <h1>我的知识花园</h1>
          <p>
            {planted.length
              ? "已种下 " +
                planted.length +
                " 门课　·　" +
                leaves +
                " 片叶　·　" +
                flowers.length +
                " 朵花"
              : "第一次学习种下种子，学完一门课，等它开花。"}
          </p>
          {user ? (
            <>
              <progress
                aria-label="花园今日进度"
                value={learned}
                max={goal * 60}
              />
              <a href="#plan">
                今日 {durationText(learned)} / {goal} 分钟{"　"}
                {learned >= goal * 60 ? "已达标" : "调整目标"} <ArrowRight />
              </a>
            </>
          ) : (
            <a href="#plan">
              定制学习目标 <ArrowRight />
            </a>
          )}
        </div>
        {planted.length > 0 ? (
          <div className="plantRow" aria-label="我的植物">
            {planted.length > 4 && (
              <button
                aria-label="上一组植物"
                onClick={() =>
                  slide(
                    start
                      ? start - 4
                      : Math.floor((planted.length - 1) / 4) * 4,
                  )
                }
              >
                <ChevronLeft />
              </button>
            )}
            {planted.slice(start, start + 4).map((c) => {
              const n = shelf[c.id].done?.length || 0,
                done = progress(c) === 100;
              return (
                <a
                  href={"#garden/" + c.id}
                  key={c.id}
                  title={c.title}
                  aria-label={
                    c.title +
                    " · " +
                    (done ? "已开花" : n ? n + " 片叶" : "种子")
                  }
                >
                  <Flora leaves={n} bloom={done} index={courses.indexOf(c)} />
                  <span>{labels[c.id]}</span>
                </a>
              );
            })}
            {planted.length > 4 && (
              <button
                aria-label="下一组植物"
                onClick={() =>
                  slide(start + 4 >= planted.length ? 0 : start + 4)
                }
              >
                <ChevronRight />
              </button>
            )}
          </div>
        ) : (
          <a className="firstSeed" href="#discover">
            <Sprout /> 去选第一门课
          </a>
        )}
      </div>
      <div className="gardenBar">
        {["成长徽章 " + earned + "/7", "学习报告"].map((t, i) => {
          const k = i ? "report" : "awards";
          return (
            <button
              key={k}
              aria-expanded={view === k}
              onClick={() => setView(view === k ? "" : k)}
            >
              {i ? <Leaf /> : <Award />}
              {t}
            </button>
          );
        })}
      </div>
      {view === "awards" && (
        <div className="badges">
          {badges.map(({ name, icon: Icon, have, rule }) => (
            <article key={name} data-earned={!!have}>
              <Icon />
              <div>
                <b>{name}</b>
                <small>{have ? "已获得 · " + have : "待解锁"}</small>
                <p>{rule}</p>
              </div>
            </article>
          ))}
          {reached.length > 0 && (
            <div className="goldTrees">
              <strong>金桂树下</strong>
              {reached.map((r) => (
                <a key={r.href} href={r.href}>
                  {r.title} ↗
                </a>
              ))}
            </div>
          )}
          {!routes && <p role="status">暂时无法读取自定义路线，请稍后刷新。</p>}
          <p>
            植物跟随课程进度，金桂和风车对应现有路线和作品。暂停学习不会使花园枯萎。
          </p>
        </div>
      )}
      {view === "report" &&
        (user ? (
          <Almanac days={days} />
        ) : (
          <div className="cmActions">
            <p>登录后按月或按年查看学习记录，制作分享海报。</p>
            <button onClick={promptLogin}>登录查看</button>
          </div>
        ))}
    </section>
  );
}
