import { categories } from "./course-categories";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  Plus,
  X,
} from "lucide-react";
import { community } from "./community-api";
import { promptLogin } from "./hub";
import { courses, type Course } from "./courses";
import {
  courseFor,
  routeProgress,
  stepTitle,
  type RouteCourse,
} from "./route-progress";
import { Share } from "./share";
import "./custom-routes.css";
import { LearningMap } from "./reading";

export type CustomStep = RouteCourse & {
  available: boolean;
  url?: string;
};
type Step = CustomStep;

type Draft = {
  title: string;
  description: string;
  shared: boolean;
  listed: boolean;
  category: string;
  steps: Step[];
};
type SavedRoute = Draft & {
  id: string;
  owner: string;
  editable: boolean;
  saved: boolean;
  version: number;
};
type Template = Pick<Draft, "title" | "description" | "category" | "steps"> & {
  draftId: string;
  username: string;
  owner: string;
  skipped: number;
};
type Recommendation = {
  id: string;
  title: string;
  url: string;
  withdrawn: boolean;
};

const path = "learning-routes";
const empty: Draft = {
  title: "",
  description: "",
  shared: false,
  listed: false,
  category: "其他",
  steps: [],
};
const stepKey = (step: Step) => step.kind + "/" + step.id;

async function loadChoices() {
  return (await community<Recommendation[]>("recommendations")).filter(
    (item) => !item.withdrawn,
  );
}

export function CustomRoutes({
  id,
  templateRequested,
  username: user,
  accountLoading,
  progress,
  completedRecommendations,
  onComplete,
  onStudy,
  continueRequested,
  onContinueReady,
}: {
  id?: string;
  templateRequested: boolean;
  username: string;
  accountLoading: boolean;
  progress: (course: Course) => number;
  completedRecommendations: ReadonlySet<string>;
  onComplete: (id: string, completed: boolean) => void;
  onStudy: (step: CustomStep, routeId: string) => void;
  continueRequested: boolean;
  onContinueReady: (routeId: string, next?: CustomStep) => void;
}) {
  const [routes, setRoutes] = useState<SavedRoute[]>([]);
  const [savedRoutes, setSavedRoutes] = useState<SavedRoute[]>([]);
  const [route, setRoute] = useState<SavedRoute>();
  const [template, setTemplate] = useState<Template>();
  const [draft, setDraft] = useState<Draft>();
  const [choices, setChoices] = useState<Recommendation[]>([]);
  const [loadedFor, setLoadedFor] = useState<string>();
  const loading = accountLoading || loadedFor !== user;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (accountLoading) return;
    let active = true;
    setMessage("");
    setRoute(undefined);
    setTemplate(undefined);
    setRoutes([]);
    setSavedRoutes([]);
    setDraft(undefined);
    async function load() {
      try {
        if (templateRequested && id) {
          if (!user) return;
          const [source, recommendations] = await Promise.all([
            community<Template>(
              path + "/" + encodeURIComponent(id) + "/template",
            ),
            loadChoices(),
          ]);
          if (!active) return;
          if (source.username !== user)
            throw Error("登录账号已变化，请重新打开模板。");
          setChoices(recommendations);
          setTemplate(source);
          setDraft({
            ...empty,
            title:
              source.title.length <= 76
                ? source.title + "（副本）"
                : source.title,
            description: source.description,
            category: source.category,
            steps: source.steps,
          });
        } else if (id) {
          const detail = await community<SavedRoute>(
            path + "/" + encodeURIComponent(id),
          );
          if (active) setRoute(detail);
        } else if (user) {
          const [owned, saved] = await Promise.all([
            community<SavedRoute[]>(path),
            community<SavedRoute[]>(path + "/saved"),
          ]);
          if (!active) return;
          setRoutes(owned);
          setSavedRoutes(saved);
        }
      } catch (error) {
        if (active)
          setMessage(
            error instanceof Error ? error.message : "无法读取学习路线。",
          );
      } finally {
        if (active) setLoadedFor(user);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, user, accountLoading, templateRequested]);

  const { percent, summarize } = routeProgress(
    progress,
    completedRecommendations,
  );
  const { finished, total, next } = summarize(route?.steps ?? []);
  useEffect(() => {
    if (route && continueRequested && !draft && !loading)
      onContinueReady(route.id, next);
  }, [route, continueRequested, draft, next, loading, onContinueReady]);

  async function perform(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await job();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function favorite(item: SavedRoute, saved: boolean) {
    if (!user) {
      promptLogin();
      return;
    }
    void perform(async () => {
      const result = await community<{ saved: boolean }>(
        path + "/" + item.id + "/saved",
        "PUT",
        { username: user, saved },
      );
      setRoute((current) =>
        current?.id === item.id ? { ...current, saved: result.saved } : current,
      );
      if (!result.saved)
        setSavedRoutes((current) =>
          current.filter((entry) => entry.id !== item.id),
        );
      setMessage(result.saved ? "已收藏到我的学习路线。" : "已取消收藏。");
    });
  }

  function edit() {
    void perform(async () => {
      setChoices(await loadChoices());
      setDraft(
        route
          ? {
              title: route.title,
              description: route.description,
              shared: route.shared,
              listed: route.listed,
              category: route.category,
              steps: route.steps,
            }
          : empty,
      );
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || (templateRequested && !template)) return;
    void perform(async () => {
      const body = {
        ...draft,
        steps: draft.steps.map(({ kind, id }) => ({ kind, id })),
        version: route?.version,
      };
      if (template && id) {
        const currentHash = location.hash;
        const copy = await community<SavedRoute>(
          path + "/" + encodeURIComponent(id) + "/copies",
          "POST",
          { ...body, username: template.username, draftId: template.draftId },
        );
        if (location.hash === currentHash)
          location.replace("#custom-route/" + copy.id);
        return;
      }
      const saved = await community<SavedRoute>(
        route ? path + "/" + route.id : path,
        route ? "PUT" : "POST",
        body,
      );
      setDraft(undefined);
      if (route) {
        setRoute(saved);
        setMessage("路线已保存。");
      } else location.hash = "custom-route/" + saved.id;
    });
  }

  const original = "#custom-route/" + encodeURIComponent(id ?? "");
  function cancelEdit() {
    if (templateRequested) location.replace(original);
    else setDraft(undefined);
  }

  return (
    <div className="customRoutes">
      <a
        className="backLearn"
        href={templateRequested ? original : id ? "#my-routes" : "#routes"}
      >
        <ArrowLeft />
        {templateRequested ? "查看原路线" : id ? "我的路线" : "全部学习路线"}
      </a>
      {templateRequested && (
        <div className="templateIntroduction">
          <h1>用模板创建学习路线</h1>
          {!user && !loading && (
            <>
              <p>登录后可以调整课程顺序，保存到自己的学习路线。</p>
              <button className="primary" onClick={promptLogin}>
                登录并使用模板
              </button>
            </>
          )}
          {template && !loading && (
            <>
              <p>
                原路线《{template.title}》由 {template.owner}{" "}
                整理。你可以自由调整这份草稿，保存后它会独立保留。
              </p>
              {template.skipped > 0 && (
                <p role="status">
                  已跳过 {template.skipped} 门下架的推荐课程。
                </p>
              )}
            </>
          )}
        </div>
      )}
      {message && !draft && (
        <p role="status">
          {message}
          {templateRequested && <a href="#route-plaza">去学习路线广场</a>}
        </p>
      )}
      {loading && <p role="status">正在读取学习路线…</p>}
      {!id && (
        <div className="customHeading">
          <div>
            <h1>我的学习路线</h1>
            <p>把站内短课和社区推荐课程排成自己的学习顺序。</p>
          </div>
          {user && !draft && (
            <button className="primary" disabled={busy} onClick={edit}>
              <Plus />
              创建路线
            </button>
          )}
          {!user && !loading && (
            <button className="primary" onClick={promptLogin}>
              登录后创建路线
            </button>
          )}
        </div>
      )}
      {draft && !loading && (
        <RouteEditor
          draft={draft}
          copying={!!template}
          message={message}
          recommendations={choices}
          busy={busy}
          onChange={setDraft}
          onSave={save}
          onCancel={cancelEdit}
        />
      )}
      {!id && user && !draft && !loading && (
        <>
          <section className="routeLibrary">
            <h2>我创建的路线</h2>
            {!routes.length ? (
              <p>还没有创建学习路线。</p>
            ) : (
              <ul className="customRouteList">
                {routes.map((item) => {
                  const { finished, total } = summarize(item.steps);
                  return (
                    <li key={item.id}>
                      <a href={"#custom-route/" + item.id}>
                        <strong>{item.title}</strong>
                        <span>
                          已完成 {finished} / {total} 门 ·{" "}
                          {item.listed
                            ? "广场公开"
                            : item.shared
                              ? "链接可见"
                              : "仅自己可见"}{" "}
                          <ArrowRight />
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="routeLibrary">
            <h2>我收藏的路线</h2>
            {!savedRoutes.length ? (
              <p>打开别人分享的路线后，可以收藏到这里。</p>
            ) : (
              <ul className="customRouteList favoriteRouteList">
                {savedRoutes.map((item) => {
                  const { finished, total, next } = summarize(item.steps);
                  return (
                    <li key={item.id}>
                      <div>
                        <a href={"#custom-route/" + item.id}>{item.title}</a>
                        <small>
                          {item.owner} · 已完成 {finished} / {total} 门
                        </small>
                      </div>
                      <div className="customActions">
                        {next && (
                          <a href={"#custom-route/" + item.id + "/continue"}>
                            继续学习
                            <ArrowRight aria-hidden="true" />
                          </a>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => favorite(item, false)}
                        >
                          取消收藏
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
      {route && !draft && !loading && (
        <>
          <div className="customHeading">
            <div>
              <h1>{route.title}</h1>
              {route.description && <p>{route.description}</p>}
              <small>
                由 {route.owner} 整理 · {route.category} · {route.steps.length}{" "}
                门课程
              </small>
            </div>
            <div className="customActions">
              {route.editable && (
                <button className="primary" onClick={edit} disabled={busy}>
                  编辑路线
                </button>
              )}
              {route.shared && !route.editable && (
                <button
                  className="routeFavorite"
                  disabled={busy}
                  aria-pressed={route.saved}
                  onClick={() => favorite(route, !route.saved)}
                >
                  <Bookmark
                    fill={route.saved ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                  {route.saved ? "取消收藏路线" : "收藏路线"}
                </button>
              )}
              {route.shared && !route.editable && total > 0 && (
                <a className="routeTemplate" href={original + "/template"}>
                  用作模板
                </a>
              )}
              {route.shared && (
                <Share
                  label="分享整条路线"
                  title={route.title}
                  path={"custom-route/" + route.id}
                  lines={[
                    route.description,
                    ...route.steps.map(
                      (item, index) =>
                        index +
                        1 +
                        ". " +
                        stepTitle(item) +
                        (item.url ? "\n" + item.url : ""),
                    ),
                  ].filter(Boolean)}
                />
              )}
            </div>
          </div>
          {route.editable && (
            <p>
              {route.listed
                ? "已公开到学习路线广场。"
                : route.shared
                  ? "持有链接的人可查看这条路线。"
                  : "仅自己可见。编辑路线可开启链接分享。"}
            </p>
          )}
          <section className="customProgress">
            <div>
              <h2>学习进度</h2>
              <p>
                已完成 {finished} / {total} 门可学课程
                {route.steps.length > total &&
                  " · " + (route.steps.length - total) + " 门暂不可用"}
              </p>
              {total > 0 && (
                <progress
                  aria-label="自定义路线进度"
                  max={total}
                  value={finished}
                />
              )}
            </div>
            {next ? (
              <button
                className="primary"
                onClick={() => onStudy(next, route.id)}
              >
                继续学习
                <ArrowRight />
              </button>
            ) : total > 0 ? (
              <p role="status">
                {route.steps.length === total
                  ? "路线已完成"
                  : "可学课程已全部完成"}
              </p>
            ) : (
              <p role="status">暂时没有可学课程</p>
            )}
          </section>
          <LearningMap
            items={route.steps.map((step) => ({
              title: stepTitle(step),
              percent: step.available ? percent(step) : 0,
              available: step.available,
              action: () => onStudy(step, route.id),
            }))}
          />
          <ol className="routeSteps">
            {route.steps.map((item, index) => {
              const course = courseFor(item);
              const amount = percent(item);
              const completed = amount === 100;
              return (
                <li
                  key={index}
                  className={next === item ? "customNext" : undefined}
                >
                  <span className="routeStep" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h2>{stepTitle(item)}</h2>
                    <small>
                      {item.available
                        ? (course ? "站内短课" : "社区推荐") +
                          " · " +
                          (completed
                            ? "已完成"
                            : course
                              ? "学习进度 " + amount + "%"
                              : "未完成")
                        : "当前不可打开"}
                    </small>
                  </div>
                  {item.available && (
                    <div className="customActions routeStepActions">
                      <button onClick={() => onStudy(item, route.id)}>
                        {course ? (completed ? "回顾" : "学习") : "查看推荐"}{" "}
                        <ArrowRight />
                      </button>
                      {!course && item.id && (
                        <button
                          onClick={() => onComplete(item.id!, !completed)}
                        >
                          {completed ? "取消完成" : "标记完成"}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}

function RouteEditor({
  draft,
  copying,
  message,
  recommendations,
  busy,
  onChange,
  onSave,
  onCancel,
}: {
  draft: Draft;
  copying: boolean;
  message: string;
  recommendations: Recommendation[];
  busy: boolean;
  onChange: (draft: Draft) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [selection, select] = useState("");
  const internal: Step[] = courses.map(({ id, title }) => ({
    kind: "course",
    id,
    title,
    available: true,
  }));
  const external: Step[] = recommendations.map(({ id, title, url }) => ({
    kind: "recommendation",
    id,
    title,
    url,
    available: true,
  }));
  const available = (items: Step[]) =>
    items.filter(
      (item) =>
        !draft.steps.some((selected) => stepKey(selected) === stepKey(item)),
    );
  const internalOptions = available(internal);
  const externalOptions = available(external);

  function move(index: number, direction: number) {
    const steps = [...draft.steps];
    [steps[index], steps[index + direction]] = [
      steps[index + direction],
      steps[index],
    ];
    onChange({ ...draft, steps });
  }

  function add() {
    const entry = [...internalOptions, ...externalOptions].find(
      (item) => stepKey(item) === selection,
    );
    if (entry && draft.steps.length < 20) {
      onChange({ ...draft, steps: [...draft.steps, entry] });
      select("");
    }
  }

  return (
    <form className="recommendForm customRouteEditor" onSubmit={onSave}>
      <h2>{copying ? "调整我的副本" : "编辑学习路线"}</h2>
      <label>
        路线名称
        <input
          value={draft.title}
          maxLength={80}
          required
          disabled={busy}
          onChange={(event) =>
            onChange({ ...draft, title: event.target.value })
          }
        />
      </label>
      <label>
        学习目标（可选）
        <textarea
          value={draft.description}
          maxLength={400}
          disabled={busy}
          onChange={(event) =>
            onChange({ ...draft, description: event.target.value })
          }
        />
      </label>
      <div className="customActions">
        <label>
          选择课程
          <select
            aria-label="选择课程"
            value={selection}
            disabled={busy || draft.steps.length >= 20}
            onChange={(event) => select(event.target.value)}
          >
            <option value="">请选择</option>
            {[
              { label: "站内短课", items: internalOptions },
              { label: "社区推荐", items: externalOptions },
            ].map(({ label, items }) => (
              <optgroup key={label} label={label}>
                {items.map((item) => (
                  <option key={stepKey(item)} value={stepKey(item)}>
                    {stepTitle(item)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!selection || busy || draft.steps.length >= 20}
          onClick={add}
        >
          <Plus />
          加入路线
        </button>
      </div>
      <ol className="customOrdered">
        {draft.steps.map((item, index) => (
          <li key={stepKey(item)}>
            <span>
              {index + 1}. {stepTitle(item)}
            </span>
            <div className="customActions">
              <button
                type="button"
                aria-label={"上移 " + stepTitle(item)}
                disabled={busy || index === 0}
                onClick={() => move(index, -1)}
              >
                <ArrowUp />
              </button>
              <button
                type="button"
                aria-label={"下移 " + stepTitle(item)}
                disabled={busy || index === draft.steps.length - 1}
                onClick={() => move(index, 1)}
              >
                <ArrowDown />
              </button>
              <button
                type="button"
                aria-label={"移除 " + stepTitle(item)}
                disabled={busy}
                onClick={() =>
                  onChange({
                    ...draft,
                    steps: draft.steps.filter(
                      (_, position) => position !== index,
                    ),
                  })
                }
              >
                <X />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {copying ? (
        <small>
          副本首次保存时仅自己可见。学习进度沿用你的记录，保存后可单独开启分享。
        </small>
      ) : (
        <>
          <label className="recommendCheck">
            <input
              type="checkbox"
              checked={draft.shared}
              disabled={busy}
              onChange={(event) =>
                onChange({
                  ...draft,
                  shared: event.target.checked,
                  listed: draft.listed && event.target.checked,
                })
              }
            />
            允许持链接的人查看
          </label>
          <label className="recommendCheck">
            <input
              type="checkbox"
              checked={draft.listed}
              disabled={busy}
              onChange={(event) =>
                onChange({
                  ...draft,
                  shared: draft.shared || event.target.checked,
                  listed: event.target.checked,
                })
              }
            />
            发布到学习路线广场
          </label>
          <small>
            {draft.listed
              ? "保存后，所有人都能在广场找到这条路线，也能通过链接查看。"
              : draft.shared
                ? "保存后，持有链接的人仍能查看，路线不会出现在广场。"
                : "保存后，只有你能查看这条路线。"}
          </small>
        </>
      )}
      <label>
        路线分类
        <select
          aria-label="路线分类"
          value={draft.category}
          disabled={busy}
          onChange={(event) =>
            onChange({ ...draft, category: event.target.value })
          }
        >
          {categories.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </label>

      {message && <p role="alert">{message}</p>}
      <div className="customActions">
        <button
          className="primary"
          disabled={busy || !draft.title.trim() || !draft.steps.length}
        >
          {copying ? "保存为我的路线" : "保存路线"}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          取消
        </button>
      </div>
    </form>
  );
}
