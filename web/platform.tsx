import { RoutePlaza } from "./route-plaza";
import { ProgressAccount } from "./account-panel";
import { useAccountProgress, type LearningProgress } from "./account-progress";
import { CustomRoutes, type CustomStep } from "./custom-routes";
import {
  isRouteId,
  useRecommendationProgress,
} from "./recommendation-progress";
import { Recommendations } from "./recommendations";
import { Share } from "./share";
import { knowledgeCards, schedule, type ReviewDeck } from "./knowledge-cards";
import { LessonCard, Review, useReviewDeck } from "./review";
import { learningRoutes } from "./learning-routes";
import { Routes, RouteContext } from "./routes";
import { Contributor } from "./contributor";
import { CourseCommunity, type ShareDraft } from "./community";
import { Tutor } from "./tutor";
import { redirectStudio, standalone, fallback } from "./studio-link";
import { lazy, useState, useEffect } from "react";
import {
  Search,
  Bookmark,
  ArrowRight,
  ArrowLeft,
  Check,
  BookOpen,
  Layers,
  ChevronRight,
  Play,
  CheckCircle2,
  X,
} from "lucide-react";
import { courses, type Course } from "./courses";
import { Cover } from "./cover";
import { Lab } from "./lab";
import { practiceMap } from "./practice-map";
import "./learn.css";
import { useHub } from "./hub";
import {
  LearningStatus,
  HubPage,
  Discovery,
  FeaturedPacks,
  hubPages,
} from "./hub-pages";
import { PackShelf } from "./packs";
import { Author } from "./portfolio";
import "./hub.css";
import { MainLinks, Sections, NextStep } from "./navigation";
import { SiteHeader, Wordmark } from "./edition";
import { Welcome } from "./welcome";
import { ChapterHeading } from "./reading";
import { Wing, QuizGuide } from "./wing";
import { ReadingLight } from "./light";
import { Handbook } from "./handbook";
import { Starter } from "./starter";
import { rememberCourse } from "./recent";
import { OfflineStrip } from "./travel";
import { Chapter, SkipToContent } from "./ui";
const Trial = lazy(() => import("./trial"));
const Garden = lazy(() =>
  import("./garden").then((m) => ({ default: m.Garden })),
);

type RecordData = {
  saved?: boolean;
  done?: number[];
  current?: number;
  updated?: number;
  passed?: boolean;
};
export type Shelf = Record<string, RecordData>;

const key = "clipmind.learning.1";
const read = (): Shelf => JSON.parse(localStorage.getItem(key) || "{}") ?? {};
const percent = (d: RecordData, c: Course) =>
  Math.round(
    (((d.done?.length || 0) + Number(!!d.passed)) * 100) /
      (c.lessons.length + 1),
  );
function locationRoute() {
  return location.hash.slice(1) || (standalone ? "discover" : "welcome");
}
function nav(to: string) {
  location.hash = to;
  window.scrollTo(0, 0);
}
function Mark({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <button
      className={"saveCourse " + (on ? "marked" : "")}
      aria-label={on ? "取消收藏" : "收藏课程"}
      aria-pressed={on}
      onClick={toggle}
    >
      <Bookmark fill={on ? "currentColor" : "none"} />
    </button>
  );
}
export function Platform() {
  const [where, setWhere] = useState(locationRoute);
  useEffect(() => {
    function change() {
      if (redirectStudio()) return;
      setWhere(locationRoute());
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  if (!standalone && where === "welcome") return <Welcome />;
  return <StudyRoom where={where} setWhere={setWhere} />;
}

function StudyRoom({
  where,
  setWhere,
}: {
  where: string;
  setWhere: (where: string) => void;
}) {
  const guestReview = useReviewDeck();
  const recommendationProgress = useRecommendationProgress();
  const account = useAccountProgress(!standalone);
  const [focusMode, setFocusMode] = useState(false);
  const hub = useHub(account.username, !standalone && !account.loading, where);
  const accountDeck: ReviewDeck = Object.fromEntries(
    Object.entries(account.reviews).flatMap(([id, record]) =>
      record.active ? [[id, { stage: record.stage, due: record.due }]] : [],
    ),
  );
  const review = account.username
    ? {
        deck: accountDeck,
        storageError: false,
        add(id: string) {
          if (!accountDeck[id])
            account.setReview(id, { stage: 0, due: Date.now() });
        },
        remove(id: string) {
          account.setReview(id);
        },
        rate(id: string, remembered: boolean) {
          const record = accountDeck[id];
          const now = Date.now();
          if (record && record.due <= now) {
            account.setReview(id, schedule(record, remembered, now));
            void hub.event("review", "course/" + id, remembered);
          }
        },
      }
    : guestReview;
  const [draft, setDraft] = useState<ShareDraft & { course: string }>();
  useEffect(() => {
    if (!account.username) setDraft(undefined);
  }, [account.username]);
  const [origin, fromPage] = useState("discover");
  const [localShelf, setShelf] = useState<Shelf>({});
  const shelf: Shelf = account.username
    ? Object.fromEntries(
        courses.map(({ id }) => [
          id,
          { ...account.courses[id], saved: account.bookmarks[id]?.saved },
        ]),
      )
    : localShelf;
  const completedRecommendations = account.username
    ? new Set(
        Object.entries(account.recommendations)
          .filter(([, mark]) => mark.completed)
          .map(([id]) => id),
      )
    : recommendationProgress.done;
  const browserProgress: LearningProgress = {
    courses: Object.fromEntries(
      courses.flatMap(({ id }) => {
        const record = localShelf[id];
        return record?.updated
          ? [
              [
                id,
                {
                  done: record.done ?? [],
                  passed: !!record.passed,
                  current: record.current,
                  updated: record.updated,
                },
              ],
            ]
          : [];
      }),
    ),
    recommendations: Object.fromEntries(
      [...recommendationProgress.done].map((id) => [
        id,
        { completed: true, updated: 0 },
      ]),
    ),
    bookmarks: Object.fromEntries(
      courses.flatMap(({ id }) =>
        localShelf[id]?.saved ? [[id, { saved: true, updated: 0 }]] : [],
      ),
    ),
    reviews: Object.fromEntries(
      Object.entries(guestReview.deck).map(([id, record]) => [
        id,
        { ...record, active: true, updated: 0 },
      ]),
    ),
  };
  function completeRecommendation(id: string, completed: boolean) {
    if (completed) void hub.event("lesson", "external/" + id);
    if (account.username) account.setRecommendation(id, completed);
    else recommendationProgress.setComplete(id, completed);
  }
  const [problem, warn] = useState(false);
  const [q, query] = useState("");
  const [type, filter] = useState("全部");
  const [sort, order] = useState("推荐排序");
  const [traffic, setTraffic] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (standalone || sort !== "笔记热度") return;
    const controller = new AbortController();
    fetch("/api/community/note-traffic", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setTraffic)
      .catch(() => {
        if (!controller.signal.aborted) setTraffic(null);
      });
    return () => controller.abort();
  }, [sort]);
  const [choice, choose] = useState(-1);
  const [page, id, part, tail, context] = where.split("/");
  const hubPage = !standalone && Object.hasOwn(hubPages, page);
  const templateRequested =
    page === "custom-route" && !!id && part === "template" && !standalone;
  const customCourseRoute =
    !standalone && page === "course" && tail === "route" && isRouteId(context)
      ? context
      : undefined;
  const customRecommendationRoute =
    !standalone &&
    page === "recommendations" &&
    part === "route" &&
    isRouteId(tail)
      ? tail
      : undefined;
  const route =
    page === "routes"
      ? learningRoutes.find((item) => item.id === id)
      : undefined;
  const routeCourse = route?.steps.find(
    ({ course }) => course.id === part,
  )?.course;
  const index = routeCourse ? tail : part;
  const noteId = page === "course" && part === "note" ? tail : undefined;
  const contributor =
    page === "contributor" && !standalone && /^[a-z0-9_]{3,24}$/.test(id ?? "")
      ? id
      : "";
  const course =
    page === "course" ? courses.find((c) => c.id === id) : routeCourse;
  useEffect(() => {
    if (!standalone && !account.loading && course)
      rememberCourse(account.username, course.id);
  }, [course, account.username, account.loading]);
  useEffect(() => {
    if (hub.ready && course && /^[0-2]$/.test(index || ""))
      void hub.signal(course.id + "/" + index);
  }, [hub.ready, hub.user, course, index]);
  const mine = page === "mine",
    saved = page === "saved";
  useEffect(() => {
    function load() {
      try {
        setShelf(read());
      } catch {
        warn(true);
      }
    }
    load();
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener("storage", load);
    };
  }, []);
  useEffect(() => {
    choose(-1);
    document.title =
      ((page === "guide" && "使用指南") ||
        (page === "trial" && "剪辑体验课") ||
        (page === "starter" && "新手试学") ||
        (hubPage && hubPages[page]) ||
        course?.title ||
        contributor ||
        route?.title ||
        (templateRequested
          ? "用模板创建学习路线"
          : page === "route-plaza" && !standalone
            ? "学习路线广场"
            : (page === "my-routes" || page === "custom-route") && !standalone
              ? "自定义学习路线"
              : page === "recommendations" && !standalone
                ? "社区推荐课程"
                : page === "review"
                  ? "知识卡片"
                  : page === "routes"
                    ? "学习路线"
                    : mine
                      ? "我的学习"
                      : saved
                        ? "我的收藏"
                        : "发现课程")) + " · ClipMind";
  }, [where]);
  function update(c: Course, patch: RecordData) {
    if (account.username && patch.saved === undefined) {
      account.setCourse(c.id, patch);
      return;
    }
    const next = { ...localShelf, [c.id]: { ...localShelf[c.id], ...patch } };
    setShelf(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      warn(true);
    }
  }
  function toggle(c: Course) {
    const saved = !shelf[c.id]?.saved;
    if (account.username) account.setBookmark(c.id, saved);
    else update(c, { saved });
  }
  function coursePath(c: Course) {
    return route ? "routes/" + route.id + "/" + c.id : "course/" + c.id;
  }

  function start(
    c: Course,
    i: number,
    done?: number[],
    customId = customCourseRoute,
  ) {
    update(c, { current: i, updated: Date.now(), ...(done ? { done } : {}) });
    nav(coursePath(c) + "/" + i + (customId ? "/route/" + customId : ""));
  }
  function home(to: string) {
    query("");
    filter("全部");
    order("推荐排序");
    nav(to);
  }
  useEffect(() => {
    if (page === "saved" || page === "mine") {
      filter("全部");
      order("推荐排序");
    }
  }, [page]);
  const progress = (c: Course) => percent(shelf[c.id] || {}, c);
  function studyRoute(c: Course, customId?: string) {
    const record = shelf[c.id];
    if (!record || progress(c) === 100) {
      start(c, 0, undefined, customId);
      return;
    }
    const current = record.current;
    if (
      current !== undefined &&
      current < c.lessons.length &&
      !record.done?.includes(current)
    ) {
      start(c, current, undefined, customId);
      return;
    }
    const unfinished = c.lessons.findIndex((_, i) => !record.done?.includes(i));
    start(
      c,
      unfinished >= 0 ? unfinished : c.lessons.length,
      undefined,
      customId,
    );
  }

  function studyCustomStep(step: CustomStep, routeId: string) {
    if (!step.available || !step.id) return;
    if (step.kind === "recommendation") {
      nav("recommendations/" + step.id + "/route/" + routeId);
      return;
    }
    const selected = courses.find((item) => item.id === step.id);
    if (selected) studyRoute(selected, routeId);
  }

  function continueCustomRoute(routeId: string, next?: CustomStep) {
    const base = "custom-route/" + routeId;
    history.replaceState(history.state, "", "#" + base);
    setWhere(base);
    if (next) studyCustomStep(next, routeId);
  }

  const started = courses
    .filter((c) => shelf[c.id]?.updated)
    .sort((a, b) => shelf[b.id].updated! - shelf[a.id].updated!);
  const resume = started.filter((c) => progress(c) < 100);
  const assistantContext = {
    hub,
    course,
    lesson: index === undefined ? undefined : Number(index),
    offline: standalone,
    deck: review.deck,
    resume: resume[0],
    resumeAt: resume[0] && shelf[resume[0].id]?.current,
    last: started[0] && shelf[started[0].id]?.updated,
    choice,
    page,
    exitFocus: () => setFocusMode(false),
  };
  const list = mine
    ? started
    : saved
      ? courses.filter((c) => shelf[c.id]?.saved)
      : courses;
  const categories = mine
    ? ["全部", "学习中", "已完成"]
    : ["全部", ...new Set(courses.map((c) => c.category))];
  const [limit, setLimit] = useState(8);
  useEffect(() => setLimit(8), [q, type, sort]);
  const searchText = page === "discover" ? q.trim() : "";
  const activeType = categories.includes(type) ? type : "全部";
  const filtered = list.filter(
    (c) =>
      (activeType === "全部" ||
        (mine
          ? type === "学习中"
            ? progress(c) < 100
            : progress(c) === 100
          : c.category === type)) &&
      searchText
        .toLowerCase()
        .split(/\s+/)
        .every((word) =>
          [c.title, c.category, c.goal, ...c.lessons.flat()]
            .join(" ")
            .toLowerCase()
            .includes(word),
        ),
  );
  if (page === "discover" && sort === "推荐排序" && hub.featured?.length)
    filtered.sort(
      (a, b) =>
        Number(hub.featured!.includes(b.id)) -
        Number(hub.featured!.includes(a.id)),
    );
  if (sort === "学习进度") filtered.sort((a, b) => progress(b) - progress(a));
  if (sort === "笔记热度")
    filtered.sort((a, b) => (traffic?.[b.id] ?? 0) - (traffic?.[a.id] ?? 0));
  if (sort === "最近学习")
    filtered.sort(
      (a, b) => (shelf[b.id]?.updated || 0) - (shelf[a.id]?.updated || 0),
    );
  function card(c: Course) {
    const d = shelf[c.id] || {};
    return (
      <article className="courseCard" key={c.id}>
        <button
          className="courseOpen"
          onClick={() => {
            fromPage(page);
            nav("course/" + c.id);
          }}
        >
          <Cover id={c.id} />
          <div className="cardCopy">
            <small>
              {c.category}
              <span aria-hidden="true"> · </span>
              {c.title.split("：")[0]}
            </small>
            <h3>
              {c.title.includes("：")
                ? c.title.split("：").slice(1).join("：")
                : c.title}
            </h3>
            <div>
              <BookOpen /> {c.lessons.length} 节课 <i />{" "}
              {practiceMap[c.id] ? "互动练习" : "1 道自测"}{" "}
              <span>
                {d.updated
                  ? progress(c) === 100
                    ? "已完成"
                    : progress(c) + "%"
                  : "免费"}
              </span>
            </div>
            {d.updated && <progress max={100} value={progress(c)} />}
          </div>
        </button>
        <Mark on={!!d.saved} toggle={() => toggle(c)} />
      </article>
    );
  }
  function details(c: Course) {
    const d = shelf[c.id] || {};
    const total = c.lessons.length;
    const i = index ? Number(index) : NaN;
    const lesson = c.lessons[i];
    const card = knowledgeCards.find((item) => item.id === c.id + "/" + i);
    const [question, options, answer] = c.quiz;
    const isQuiz = i === total;
    const overview = !lesson && !isQuiz;
    const routeIndex =
      route?.steps.findIndex((step) => step.course.id === c.id) ?? -1;
    const nextRouteCourse = route?.steps
      .slice(routeIndex + 1)
      .concat(route.steps.slice(0, routeIndex))
      .find(({ course }) => progress(course) < 100)?.course;
    const back = () => {
      if (overview) {
        nav(
          customCourseRoute
            ? "custom-route/" + customCourseRoute
            : route
              ? "routes/" + route.id
              : origin,
        );
      } else
        nav(
          coursePath(c) +
            (customCourseRoute ? "/detail/route/" + customCourseRoute : ""),
        );
    };
    return (
      <div
        className={
          "coursePage" + (!overview && focusMode ? " focusReading" : "")
        }
      >
        <div className="readerTop">
          <button className="backLearn" onClick={back}>
            <ArrowLeft />
            {overview
              ? route || customCourseRoute
                ? "返回学习路线"
                : origin === "saved"
                  ? "返回收藏"
                  : origin === "mine"
                    ? "返回我的学习"
                    : "返回发现"
              : "课程详情"}
          </button>
          {!overview && focusMode && <ReadingLight />}
          {!overview && (
            <button
              aria-pressed={focusMode}
              onClick={() => setFocusMode(!focusMode)}
            >
              {focusMode ? "退出专注" : "专注阅读"}
            </button>
          )}
        </div>
        {route && <RouteContext route={route} course={c} />}
        {customCourseRoute && (
          <div className="routeContext">
            <a href={"#custom-route/" + customCourseRoute}>返回自定义路线</a>
            <span>站内短课 · 进度 {progress(c)}%</span>
          </div>
        )}
        {overview && (
          <div className="overview">
            <Cover id={c.id} />
            <div>
              <small>
                {c.category}　 /　 免费短课
                {practiceMap[c.id] ? "　·　互动练习" : ""}
              </small>
              <h1>{c.title}</h1>
              <p>{c.goal}</p>
              <div className="learnActions">
                <button
                  className="primary"
                  onClick={() => {
                    if (route || customCourseRoute)
                      studyRoute(c, customCourseRoute);
                    else start(c, progress(c) === 100 ? 0 : (d.current ?? 0));
                  }}
                >
                  {progress(c) === 100
                    ? "重新阅读"
                    : d.updated
                      ? "继续学习"
                      : "开始学习"}
                  <ArrowRight />
                </button>
                {!standalone && (
                  <Tutor
                    key={c.id}
                    scope={c.id}
                    onShare={(chapter, summary) => {
                      setDraft({
                        course: c.id,
                        chapter,
                        summary: summary.slice(0, 600),
                      });
                      requestAnimationFrame(() =>
                        document
                          .getElementById("course-community")
                          ?.scrollIntoView({ block: "start" }),
                      );
                    }}
                    parts={c.lessons.map(([name, ...body], i) => ({
                      name,
                      text: [name, ...body].join("\n"),
                      link: "#course/" + c.id + "/" + i,
                    }))}
                  />
                )}
                <Share
                  label="分享课程"
                  title={c.title}
                  path={"course/" + c.id}
                  lines={[
                    c.goal,
                    ...c.lessons.map(([name], i) => i + 1 + ". " + name),
                  ]}
                />
                <Mark on={!!d.saved} toggle={() => toggle(c)} />
              </div>
            </div>
          </div>
        )}
        <div className={"syllabus " + (overview ? "wide" : "")}>
          <aside>
            <h2>{overview ? "课程目录" : c.title}</h2>
            <p>学习进度　{progress(c)}%</p>
            <progress max={100} value={progress(c)} />
            {[...c.lessons.map((l) => l[0]), "课后自测"].map((name, j) => (
              <button
                key={j}
                className={i === j ? "chosen" : ""}
                onClick={() => start(c, j)}
              >
                {(j === total ? d.passed : d.done?.includes(j)) ? (
                  <CheckCircle2 />
                ) : (
                  <b>{String(j + 1).padStart(2, "0")}</b>
                )}
                {name}
                <ChevronRight />
              </button>
            ))}
          </aside>
          {lesson && (
            <article className="reader">
              <ChapterHeading
                course={c}
                done={d.done || []}
                index={i}
                passed={d.passed}
                open={(j) => start(c, j)}
              />
              <p>{lesson[1]}</p>
              <div className="case">
                <strong>看个例子</strong>
                <p>{lesson[2]}</p>
              </div>
              <h3>动手试试</h3>
              <Lab
                key={c.id + "/" + i}
                course={c}
                index={i}
                hub={hub}
                offline={standalone}
              />
              <p>{lesson[3]}</p>
              <Wing
                key={where + "/" + account.username}
                ctx={assistantContext}
                inline
              />
              {card && <LessonCard card={card} controls={review} />}
              <div className="learnActions">
                {i > 0 && (
                  <button onClick={() => start(c, i - 1)}>上一节</button>
                )}
                <button
                  className="primary"
                  onClick={() => {
                    void hub.event("lesson", "course/" + c.id + "/" + i);
                    start(c, i + 1, [...new Set([...(d.done || []), i])]);
                  }}
                >
                  <Check />
                  {i === total - 1 ? "完成并自测" : "完成，下一节"}
                </button>
              </div>
            </article>
          )}
          {isQuiz && (
            <article className="reader">
              <ChapterHeading
                course={c}
                done={d.done || []}
                index={i}
                passed={d.passed}
                open={(j) => start(c, j)}
              />
              <h2>{question}</h2>
              {options.map((option, j) => (
                <button
                  key={j}
                  className={
                    "answer " +
                    (choice === j ? (j === answer ? "correct" : "wrong") : "")
                  }
                  onClick={() => {
                    choose(j);
                    void hub.event("quiz", "course/" + c.id, j === answer);
                    if (j === answer)
                      update(c, {
                        passed: true,
                        current: total,
                        updated: Date.now(),
                      });
                  }}
                >
                  {String.fromCharCode(65 + j)}　{option}
                </button>
              ))}
              <p role="status">
                {choice === -1
                  ? d.passed
                    ? "已通过，可以再次练习。"
                    : "选择一项查看结果。"
                  : choice === answer
                    ? "答对了！"
                    : "再试一次。"}
              </p>
              {choice >= 0 && (
                <QuizGuide key={choice} course={c} choice={choice} />
              )}
              {(d.passed || choice === answer) && (
                <button
                  className="primary"
                  onClick={() => {
                    if (progress(c) < 100) {
                      start(
                        c,
                        c.lessons.findIndex((_, j) => !d.done?.includes(j)),
                      );
                    } else if (customCourseRoute)
                      nav("custom-route/" + customCourseRoute + "/continue");
                    else if (!route) home("mine");
                    else if (nextRouteCourse) studyRoute(nextRouteCourse);
                    else nav("routes/" + route.id);
                  }}
                >
                  {progress(c) === 100
                    ? customCourseRoute
                      ? "继续路线"
                      : route
                        ? nextRouteCourse
                          ? "继续下一门课"
                          : "查看路线完成情况"
                        : "已完成，查看我的学习"
                    : "继续未完成的小节"}
                  <ArrowRight />
                </button>
              )}
            </article>
          )}
        </div>
        {!standalone && (
          <a className="cmLine" href={"#garden/" + c.id}>
            查看这门课的知识树 →
          </a>
        )}
        {overview && !standalone && <PackShelf hub={hub} course={c.id} />}
        {overview && !standalone && (
          <CourseCommunity
            focusNote={index === "note" ? noteId : undefined}
            key={c.id + "/" + account.username}
            user={account.username}
            course={{
              id: c.id,
              title: c.title,
              chapters: c.lessons.map(([name]) => name),
            }}
            draft={draft?.course === c.id ? draft : undefined}
            onDraft={(value) =>
              setDraft(value ? { ...value, course: c.id } : undefined)
            }
          />
        )}
      </div>
    );
  }
  return (
    <div className="learn" data-page={page}>
      <SkipToContent />
      <SiteHeader
        page={page}
        standalone={standalone}
        home={home}
        motion={
          <Wing key={where + "/" + account.username} ctx={assistantContext} />
        }
        account={
          !standalone && (
            <ProgressAccount
              account={account}
              browserProgress={browserProgress}
            />
          )
        }
      >
        {!standalone && (
          <MainLinks hub={hub} page={page} deck={review.deck} home={home} />
        )}
      </SiteHeader>
      {!standalone && (
        <nav className="pocketNav" aria-label="底部导航">
          <MainLinks hub={hub} page={page} deck={review.deck} home={home} />
        </nav>
      )}
      <main tabIndex={-1} className="wrap" key={page}>
        {fallback && <OfflineStrip />}
        {!standalone && !course && (
          <Sections hub={hub} page={page} deck={review.deck} />
        )}
        {!standalone && hub.error && (hub.ready || !hubPage) && (
          <div role="alert" className="cmAlert">
            {hub.error}
            {hub.error === "学习数据读取失败" && (
              <button onClick={hub.retry}>重新加载</button>
            )}
            <button onClick={() => hub.warn("")}>关闭</button>
          </div>
        )}
        {!account.username &&
          recommendationProgress.storageError &&
          (page === "custom-route" ||
            page === "route-plaza" ||
            customRecommendationRoute) && (
            <p role="alert">浏览器暂时无法保存推荐课程的进度。</p>
          )}
        {problem && (
          <p role="alert">浏览器存储不可用，本次学习记录可能无法保留。</p>
        )}
        {(page === "course" && !course) ||
        (page === "routes" && id && (!route || (part && !routeCourse))) ? (
          <div className="readingStatus cm">
            <BookOpen />
            <h1>找不到这门课或路线</h1>
            <p>链接可能不完整，回到课程库重新选择。</p>
            <a className="primary" href="#discover">
              返回课程库
            </a>
          </div>
        ) : page === "trial" ? (
          <Chapter>
            <Trial />
          </Chapter>
        ) : page === "guide" ? (
          <Handbook offline={standalone} />
        ) : page === "starter" ? (
          <Starter key={id} id={id} offline={standalone} />
        ) : page === "garden" && !standalone ? (
          hub.ready ? (
            <Chapter>
              <Garden
                externalDone={completedRecommendations}
                key={account.username}
                {...{ hub, shelf, progress, id }}
              />
            </Chapter>
          ) : (
            <LearningStatus hub={hub} />
          )
        ) : hubPage ? (
          <HubPage
            key={where + "/" + account.username}
            hub={hub}
            page={page}
            id={id}
            deck={review.deck}
            progress={progress}
            resume={resume}
            study={(c) => studyRoute(c)}
            externalDone={completedRecommendations}
          />
        ) : contributor ? (
          <>
            <Author
              key={contributor + "/" + account.username}
              name={contributor}
              hub={hub}
            />
            <Contributor key={contributor} username={contributor} />
          </>
        ) : course ? (
          details(course)
        ) : page === "review" ? (
          <>
            {!standalone && (
              <a className="cmLine" href="#practice">
                学习包卡片与错题本 →
              </a>
            )}
            <Review
              id={id && part !== undefined ? id + "/" + part : undefined}
              controls={review}
            />
          </>
        ) : page === "recommendations" && !standalone ? (
          <Recommendations
            hub={hub}
            focus={id}
            focusNote={part === "note" ? tail : undefined}
            routeProgress={
              customRecommendationRoute && id
                ? {
                    routeId: customRecommendationRoute,
                    completed: completedRecommendations.has(id),
                    setComplete: (completed) =>
                      completeRecommendation(id, completed),
                  }
                : undefined
            }
          />
        ) : !standalone && (page === "my-routes" || page === "custom-route") ? (
          <CustomRoutes
            key={
              templateRequested
                ? "template/" + id + "/" + account.username
                : (id ?? "mine")
            }
            id={page === "custom-route" ? id : undefined}
            templateRequested={templateRequested}
            username={account.username}
            accountLoading={account.loading}
            progress={progress}
            completedRecommendations={completedRecommendations}
            onComplete={completeRecommendation}
            onStudy={studyCustomStep}
            continueRequested={part === "continue"}
            onContinueReady={continueCustomRoute}
          />
        ) : page === "route-plaza" && !standalone ? (
          <RoutePlaza
            username={account.username}
            accountLoading={account.loading}
            progress={progress}
            completedRecommendations={completedRecommendations}
          />
        ) : page === "routes" ? (
          <Routes
            route={route}
            progress={progress}
            onStudy={studyRoute}
            custom={!standalone}
          />
        ) : (
          <>
            {!mine && !saved ? (
              <>
                {!standalone &&
                  hub.ready &&
                  !q.trim() &&
                  activeType === "全部" && (
                    <NextStep
                      hub={hub}
                      deck={review.deck}
                      resume={resume}
                      study={(c) => {
                        fromPage("discover");
                        studyRoute(c);
                      }}
                      progress={progress}
                      externalDone={completedRecommendations}
                    />
                  )}
                <section className="learnHero">
                  <div>
                    <h1>
                      今天，想学点<span>什么？</span>
                    </h1>
                    <p>
                      {standalone
                        ? "从一个小目标开始，每天学会一点新东西。"
                        : !started.length && !account.username
                          ? "免费学短课，有疑问就点上方的小翼。"
                          : "从一门免费短课开始，边学边练，随时回顾。"}
                    </p>
                    <div className="learnSearch">
                      <Search />
                      <input
                        aria-label="搜索课程"
                        value={q}
                        onChange={(e) => query(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing)
                            document
                              .getElementById("catalog")
                              ?.scrollIntoView();
                        }}
                        placeholder="搜索课程、技能或知识点"
                      />
                      {q && (
                        <button aria-label="清空搜索" onClick={() => query("")}>
                          <X />
                        </button>
                      )}
                      <button
                        aria-label="查看搜索结果"
                        onClick={() =>
                          document.getElementById("catalog")?.scrollIntoView()
                        }
                      >
                        <ArrowRight />
                      </button>
                    </div>
                    <div className="startHere">
                      <a href="#guide">使用指南</a>
                      <span aria-hidden="true">·</span>
                      <a
                        className="trialLink"
                        data-group={hub.group}
                        href={
                          hub.group === "B" ? "#course/photo/0" : "#starter"
                        }
                      >
                        {hub.group === "B" ? "试一节手机摄影" : "免费试学"}{" "}
                        <ArrowRight size={15} />
                      </a>
                    </div>
                  </div>
                </section>
              </>
            ) : (
              <div className="shelfTitle">
                <h1>{mine ? "我的学习" : "我的收藏"}</h1>
                <p>
                  {mine
                    ? "已开始 " +
                      started.length +
                      " 门，完成 " +
                      (started.length - resume.length) +
                      " 门"
                    : "已收藏 " + list.length + " 门课程"}{" "}
                  ·{" "}
                  {account.username ? "已登录账号同步" : "记录保存在当前浏览器"}
                </p>
              </div>
            )}
            {page === "discover" &&
              !standalone &&
              !q.trim() &&
              activeType === "全部" && <Discovery />}
            {!mine &&
              !saved &&
              !q &&
              activeType === "全部" &&
              (standalone || !hub.ready) &&
              resume.length > 0 && (
                <section className="resume">
                  <h2>继续学习</h2>
                  <div>
                    {resume.slice(0, 2).map((c) => (
                      <button
                        key={c.id}
                        onClick={() => {
                          fromPage("discover");
                          start(c, shelf[c.id].current ?? 0);
                        }}
                      >
                        <Cover id={c.id} />
                        <span>
                          {c.title}
                          <small>
                            {c.lessons[shelf[c.id].current ?? 0]?.[0] ||
                              "课后自测"}{" "}
                            · {progress(c)}%
                          </small>
                        </span>
                        <Play />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            {!standalone && (mine || saved) && (
              <a
                className="cmLine"
                href={mine ? "#packs/joined" : "#packs/saved"}
              >
                {mine ? "已加入学习的学习包" : "收藏的学习包"} →
              </a>
            )}
            {standalone &&
              page === "discover" &&
              !q.trim() &&
              activeType === "全部" && (
                <a className="discoverRoutes" href="#routes">
                  <span>从哪里开始学？</span>
                  <strong>
                    看看学习路线 <ArrowRight />
                  </strong>
                </a>
              )}
            <section id="catalog">
              <div className="catalogHead">
                <h2>
                  {searchText
                    ? "搜索结果"
                    : mine
                      ? "学习记录"
                      : saved
                        ? "收藏课程"
                        : "精选课程"}
                  <small aria-live="polite">{filtered.length} 门</small>
                </h2>
                <select
                  aria-label="课程排序"
                  value={sort}
                  onChange={(e) => order(e.target.value)}
                >
                  {[
                    "推荐排序",
                    "最近学习",
                    "学习进度",
                    ...(standalone ? [] : ["笔记热度"]),
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="categories">
                {categories.map((t) => (
                  <button
                    aria-pressed={activeType === t}
                    className={activeType === t ? "selected" : ""}
                    key={t}
                    onClick={() => filter(t)}
                  >
                    {t === "全部" && <Layers />}
                    {t}
                  </button>
                ))}
              </div>
              {sort === "笔记热度" && (
                <p className="noteTraffic">
                  {traffic && Object.keys(traffic).length
                    ? "按本次服务启动以来的课程笔记访问次数排序，重复访问也计入。"
                    : "暂无笔记访问数据，沿用默认顺序。"}
                </p>
              )}
              <div className="catalogGrid">
                {(page === "discover"
                  ? filtered.slice(0, limit)
                  : filtered
                ).map(card)}
              </div>
              {page === "discover" && limit < filtered.length && (
                <div className="nextShelf">
                  <button onClick={() => setLimit((n) => n + 8)}>
                    查看更多课程{" "}
                    <small>
                      {limit} / {filtered.length}
                    </small>
                  </button>
                </div>
              )}
              {!filtered.length && (
                <div className="noCourse">
                  <img
                    src="/art/airfield.webp"
                    alt=""
                    width="184"
                    height="90"
                  />
                  <h2>
                    {list.length
                      ? "没有符合条件的课程"
                      : mine
                        ? "先选一门感兴趣的课吧"
                        : "点击课程右上角的书签即可收藏"}
                  </h2>
                  <button
                    className="primary"
                    onClick={() => {
                      if (list.length) {
                        query("");
                        filter("全部");
                      } else home("discover");
                    }}
                  >
                    {list.length ? "清除筛选" : "浏览全部课程"}
                    <ArrowRight />
                  </button>
                </div>
              )}
            </section>
            {page === "discover" &&
              !standalone &&
              !q.trim() &&
              activeType === "全部" && <FeaturedPacks hub={hub} />}
          </>
        )}
        <footer className="siteFoot">
          <a href={standalone ? "#discover" : "#welcome"}>
            <Wordmark />
          </a>
          原创免费短课
        </footer>
      </main>
    </div>
  );
}
