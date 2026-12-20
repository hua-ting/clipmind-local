import { Share } from "./share";
import { ArrowLeft, ArrowRight, CheckCircle2, Route } from "lucide-react";
import { Cover } from "./cover";
import type { Course } from "./courses";
import { learningRoutes, type LearningRoute } from "./learning-routes";
import "./routes.css";
import { LearningMap } from "./reading";

type Progress = (course: Course) => number;

const completedSteps = (route: LearningRoute, progress: Progress) =>
  route.steps.filter(({ course }) => progress(course) === 100).length;

export function RouteCards({ progress }: { progress: Progress }) {
  return (
    <div className="routeGrid">
      {learningRoutes.map((route) => {
        const completed = completedSteps(route, progress);
        const total = route.steps.length;
        return (
          <a className="routeCard" key={route.id} href={"#routes/" + route.id}>
            <Cover id={route.steps[0].course.id} />
            <div>
              <h2>{route.title}</h2>
              <p>{route.outcome}</p>
              <span>
                {completed
                  ? "完成 " + completed + " / " + total + " 门"
                  : total + " 门短课"}
                <ArrowRight />
              </span>
              {completed > 0 && (
                <progress
                  aria-label={route.title + "进度"}
                  max={total}
                  value={completed}
                />
              )}
            </div>
          </a>
        );
      })}
    </div>
  );
}

export function Routes({
  route,
  progress,
  onStudy,
  custom,
}: {
  route?: LearningRoute;
  progress: Progress;
  onStudy: (course: Course) => void;
  custom: boolean;
}) {
  if (!route) {
    return (
      <div className="routePage">
        <div className="shelfTitle">
          <h1>学习路线</h1>
          <p>选一个想完成的目标，按顺序学完相关短课。</p>
        </div>
        {custom && (
          <div className="routeChoices">
            <a className="discoverRoutes" href="#my-routes">
              <span>组合站内短课与社区推荐</span>
              <strong>
                我的学习路线 <ArrowRight />
              </strong>
            </a>
            <a className="discoverRoutes" href="#route-plaza">
              <span>浏览其他学习者公开的路线</span>
              <strong>
                学习路线广场 <ArrowRight />
              </strong>
            </a>
          </div>
        )}
        <RouteCards progress={progress} />
      </div>
    );
  }

  const completed = completedSteps(route, progress);
  const next = route.steps.find(({ course }) => progress(course) < 100);
  const total = route.steps.length;
  const started = route.steps.some(({ course }) => progress(course) > 0);
  return (
    <div className="routePage">
      <a className="backLearn routeBack" href="#routes">
        <ArrowLeft />
        全部学习路线
      </a>
      <header className="routeOverview">
        <Cover id={route.steps[0].course.id} />
        <div>
          <h1>{route.title}</h1>
          <p>{route.outcome}</p>
          <p>
            <strong>
              {completed} / {total}
            </strong>{" "}
            门课程已完成
          </p>
          <progress aria-label="路线进度" max={total} value={completed} />
          <Share
            label="分享路线"
            title={route.title}
            path={"routes/" + route.id}
            lines={[
              route.outcome,
              ...route.steps.map(
                ({ course, purpose }, i) =>
                  i + 1 + ". " + course.title + " · " + purpose,
              ),
            ]}
          />
          {next ? (
            <button className="primary" onClick={() => onStudy(next.course)}>
              {started ? "继续这条路线" : "开始这条路线"}
              <ArrowRight />
            </button>
          ) : (
            <p className="routeStatus">
              <CheckCircle2 />
              已完成路线
            </p>
          )}
        </div>
      </header>
      <LearningMap
        items={route.steps.map(({ course }) => ({
          title: course.title,
          available: true,
          percent: progress(course),
          action: () => onStudy(course),
        }))}
      />
      <ol className="routeSteps">
        {route.steps.map(({ course, purpose }, i) => {
          const current = progress(course);
          return (
            <li key={course.id}>
              <span className="routeStep" aria-hidden="true">
                {current === 100 ? <CheckCircle2 /> : i + 1}
              </span>
              <div>
                <h2>{course.title}</h2>
                <p>{purpose}</p>
                <small>
                  {current === 100
                    ? "已完成"
                    : current
                      ? "已完成 " + current + "%"
                      : course.lessons.length + " 节课 · 1 道自测"}
                </small>
              </div>
              <button
                aria-label={"打开课程 " + course.title}
                onClick={() => onStudy(course)}
              >
                {current === 100 ? "回顾" : current ? "继续" : "学习"}
                <ArrowRight />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function RouteContext({
  route,
  course,
}: {
  route: LearningRoute;
  course: Course;
}) {
  const position = route.steps.findIndex(
    (step) => step.course.id === course.id,
  );
  return (
    <div className="routeContext">
      <a href={"#routes/" + route.id}>
        <Route aria-hidden="true" />
        {route.title}
      </a>
      <span>
        第 {position + 1} 门，共 {route.steps.length} 门
      </span>
    </div>
  );
}
