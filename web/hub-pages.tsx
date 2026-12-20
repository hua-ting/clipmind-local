import { type Hub, score } from "./hub";
import { PackMaker } from "./pack-maker";
import { lazy } from "react";
import { Chapter, ReadingStatus, Action } from "./ui";
import { QuickSearch } from "./wing";
import { promptLogin } from "./hub";
import { courses } from "./courses";
import { QuestionSample } from "./tour";
import { StudyAssistant } from "./assistant";
import { PackLibrary, PackPage, PackTile } from "./packs";
import { Planner, Today, Practice, Updates } from "./learning-center";
import { Contributor } from "./contributor";
import { Preferences } from "./navigation";
import { Login } from "./pack-maker";
import { Portfolio, WorkGallery } from "./portfolio";
import type { ReviewDeck } from "./knowledge-cards";
import type { Course } from "./courses";
import { BookOpen, ArrowRight, Route, Sprout } from "lucide-react";
const Admin = lazy(() => import("./admin").then((m) => ({ default: m.Admin })));

export const hubPages: Record<string, string> = {
  admin: "管理中心",
  garden: "知识花园",
  works: "作品广场",
  notes: "我的笔记",
  settings: "账号设置",
  ask: "课程问答",
  today: "今日学习",
  packs: "学习包广场",
  pack: "社区学习包",
  "pack-template": "使用示范学习包",
  "pack-new": "制作学习包",
  "pack-copy": "创建副本",
  "pack-edit": "修订学习包",
  practice: "复习与错题",
  updates: "关注动态",
  portfolio: "学习成果",
  plan: "定制学习计划",
};
export function LearningStatus({ hub }: { hub: Hub }) {
  return (
    <ReadingStatus>
      {hub.error ? (
        <>
          <h2>暂时读不到学习记录</h2>
          <p>检查连接后重试，或者先浏览本机短课。</p>
          <div className="cmActions">
            <Action onClick={hub.retry}>重新加载</Action>
            <a href="#discover">浏览短课</a>
          </div>
        </>
      ) : (
        <>
          <h2>正在载入学习记录…</h2>
          <i />
          <i />
        </>
      )}
    </ReadingStatus>
  );
}
export function HubPage({
  hub,
  page,
  id,
  deck,
  progress,
  resume,
  study,
  externalDone,
}: {
  hub: Hub;
  page: string;
  id: string;
  deck: ReviewDeck;
  progress: (c: Course) => number;
  resume: Course[];
  study: (c: Course) => void;
  externalDone: ReadonlySet<string>;
}) {
  if (!hub.ready) return <LearningStatus hub={hub} />;
  switch (page) {
    case "works":
      return <WorkGallery hub={hub} focus={id} />;
    case "notes":
      return hub.user ? (
        <Contributor username={hub.user} personal />
      ) : (
        <Login />
      );
    case "settings":
      return <Preferences hub={hub} />;
    case "admin":
      return (
        <Chapter>
          <Admin key={hub.user} hub={hub} />
        </Chapter>
      );
    case "ask":
      return hub.user ? (
        <StudyAssistant hub={hub} initial={id} />
      ) : (
        <div className="cm qaPreview">
          <h1>课程问答</h1>
          <QuickSearch
            ctx={{
              course: courses.find((c) => c.id === id),
              offline: false,
              hub,
            }}
            login={promptLogin}
          />
          <h2>试读问答</h2>
          <QuestionSample />
        </div>
      );
    case "packs":
      return <PackLibrary hub={hub} filter={id} />;
    case "pack":
      return <PackPage hub={hub} id={id} />;
    case "today":
      return (
        <Today {...{ hub, deck, progress, resume, study, externalDone }} />
      );
    case "plan":
      return <Planner {...{ hub, progress, externalDone }} />;
    case "practice":
      return <Practice hub={hub} />;
    case "portfolio":
      return (
        <Portfolio hub={hub} progress={progress} externalDone={externalDone} />
      );
    case "updates":
      return <Updates hub={hub} />;
    default:
      return <PackMaker hub={hub} id={id} mode={page} />;
  }
}
export function Discovery() {
  return (
    <div className="cm">
      <div className="cmPaths">
        <a href="#garden">
          <Sprout />
          <strong>知识花园</strong>
          <span>找到下一门适合的课</span>
          <ArrowRight />
        </a>
        <a href="#recommendations">
          <BookOpen />
          <strong>社区好课</strong>
          <span>看看大家推荐的免费资源</span>
          <ArrowRight />
        </a>
        <a href="#route-plaza">
          <Route />
          <strong>路线广场</strong>
          <span>收藏别人整理的学习路线</span>
          <ArrowRight />
        </a>
      </div>
    </div>
  );
}
export function FeaturedPacks({ hub }: { hub: Hub }) {
  const featured = hub.packs
    .filter((p) => p.live)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3);
  if (!featured.length) return null;
  return (
    <div className="cm">
      <div className="cmSpread">
        <h2>精选学习包</h2>
        <a href="#packs">浏览全部 →</a>
      </div>
      <div className="cmGrid">
        {featured.map((p) => (
          <PackTile key={p.id} hub={hub} pack={p} />
        ))}
      </div>
    </div>
  );
}
