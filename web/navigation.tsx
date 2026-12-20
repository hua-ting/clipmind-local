import { useEffect, useState } from "react";
import {
  Compass,
  BookOpen,
  Users,
  Library,
  UserRound,
  ArrowRight,
  Sun,
  Sprout,
} from "lucide-react";
import { type Hub, promptLogin } from "./hub";
import { dueCards, currentMistakes, recommend } from "./learning-center";
import type { ReviewDeck } from "./knowledge-cards";
import type { Course } from "./courses";
import { AnswerSettings } from "./wing";
import { ReadingLight } from "./light";

const areas = [
  {
    name: "发现",
    icon: Compass,
    links: [["discover", "发现课程"]],
    related: ["course", "starter", "guide", "recommendations"],
  },
  {
    name: "学习",
    icon: BookOpen,
    links: [
      ["today", "今日学习"],
      ["routes", "学习路线"],
      ["my-routes", "我的路线"],
      ["plan", "定制计划"],
      ["mine", "学习记录"],
      ["practice", "复习与错题"],
    ],
    related: ["custom-route"],
  },
  {
    name: "社区",
    icon: Users,
    links: [
      ["packs", "学习包"],
      ["route-plaza", "路线广场"],
      ["works", "作品广场"],
      ["updates", "关注动态"],
    ],
    related: [
      "pack",
      "pack-template",
      "pack-new",
      "pack-copy",
      "pack-edit",
      "contributor",
    ],
  },
  {
    name: "知识库",
    icon: Library,
    links: [
      ["garden", "知识花园"],
      ["review", "知识卡片"],
      ["notes", "我的笔记"],
      ["saved", "我的收藏"],
      ["ask", "课程问答"],
    ],
    related: [],
  },
  {
    name: "我的",
    icon: UserRound,
    links: [
      ["portfolio", "学习成果"],
      ["settings", "账号设置"],
      ["admin", "管理中心"],
    ],
    related: [],
  },
];
function areaFor(page: string) {
  return (
    areas.find(
      (a) => a.links.some(([id]) => id === page) || a.related.includes(page),
    ) ?? areas[0]
  );
}
type NavProps = { page: string; hub: Hub; deck: ReviewDeck };
export function MainLinks({
  page,
  hub,
  deck,
  home,
}: NavProps & { home: (s: string) => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const due = dueCards(hub, deck);
  return (
    <>
      {areas.map((a) => {
        const id = a.links[0][0];
        const count =
          id === "garden"
            ? due.pack + due.regular
            : id === "packs"
              ? hub.notices.length
              : 0;
        return (
          <a
            key={id}
            href={"#" + id}
            aria-current={areaFor(page) === a ? "page" : undefined}
            onClick={(e) => {
              if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                home(id);
              }
            }}
          >
            <a.icon aria-hidden="true" />
            {a.name}
            {count > 0 && (
              <i
                className="areaSignal"
                title={count + (id === "garden" ? " 张待复习" : " 条动态")}
              />
            )}
          </a>
        );
      })}
    </>
  );
}
export function Sections({ page, hub, deck }: NavProps) {
  const area = areaFor(page);
  if (area === areas[0] || page === "course") return null;
  const due = dueCards(hub, deck);
  return (
    <nav aria-label={area.name + "栏目"} className="sectionLinks">
      {area.links
        .filter(([id]) => id !== "admin" || hub.moderator)
        .map(([id, title]) => {
          const count =
            id === "updates"
              ? hub.notices.length
              : id === "review"
                ? due.regular
                : id === "practice"
                  ? due.pack
                  : 0;
          const selected =
            id === page ||
            (page === "custom-route" && id === "my-routes") ||
            (page.startsWith("pack") && id === "packs");
          return (
            <a
              key={id}
              href={"#" + id}
              aria-current={selected ? "page" : undefined}
            >
              {title}
              {count > 0 && <b>{count}</b>}
            </a>
          );
        })}
      {area === areas[4] && hub.user && (
        <a href={"#contributor/" + hub.user}>个人主页</a>
      )}
    </nav>
  );
}

export function NextStep({
  hub,
  deck,
  resume,
  study,
  progress,
  externalDone,
}: {
  hub: Hub;
  deck: ReviewDeck;
  resume: Course[];
  study: (c: Course) => void;
  progress: (c: Course) => number;
  externalDone: ReadonlySet<string>;
}) {
  const due = dueCards(hub, deck);
  const mistakes = currentMistakes(hub).length;
  const n = due.pack + due.regular;
  const next = resume.at(0);
  const plan =
    !next &&
    hub.me.prefs &&
    recommend(hub, hub.me.prefs, progress, externalDone).find((c) => !c.done);
  const task = mistakes
    ? ["订正一道错题", "还有 " + mistakes + " 道练习值得再试一次", "#practice"]
    : n
      ? [
          "回忆一下学过的内容",
          n + " 张卡片到了复习时间",
          due.pack ? "#practice" : "#review",
        ]
      : next
        ? ["继续学习", next.title + " · " + progress(next) + "%", ""]
        : plan
          ? ["按计划学习", plan.title, "#today"]
          : hub.user
            ? ["选一条学习路线", "跟着目标，一次学一小节", "#routes"]
            : null;
  if (!task) return null;
  return (
    <section className="nextStep">
      <div className="todaySeal">
        <Sun aria-hidden="true" />
        今日学习
      </div>
      <div>
        <h2>{task[0]}</h2>
        <p>{task[1]}</p>
      </div>
      {task[2] ? (
        <a href={task[2]} className="primary">
          去看看 <ArrowRight />
        </a>
      ) : (
        <button className="primary" onClick={() => next && study(next)}>
          接着学 <ArrowRight />
        </button>
      )}
    </section>
  );
}

export function Preferences({ hub }: { hub: Hub }) {
  return (
    <section className="cm preferences">
      <h1>账号设置</h1>
      <div className="cmPanel">
        <div>
          <h2>{hub.user || "访客模式"}</h2>
          <p>
            {hub.user
              ? "学习进度、收藏和复习安排会同步到这个账号。"
              : "访客记录保存在这台设备。登录后可合并访客记录。"}
          </p>
        </div>
        <button className="primary" onClick={promptLogin}>
          {hub.user ? "管理同步与账号" : "登录或注册"}
        </button>
      </div>
      <div className="cmPanel">
        <div>
          <h2>阅读外观</h2>
          <p>日间与夜间配色在本机同步。</p>
        </div>
        <ReadingLight />
      </div>
      <AnswerSettings />
      <div className="cmPanel">
        <div>
          <h2>学习偏好</h2>
          <p>按目标、水平和时间安排每天的练习。</p>
        </div>
        <a href="#plan">
          <Sprout /> 定制计划
        </a>
      </div>
    </section>
  );
}
