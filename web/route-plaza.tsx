import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Search,
} from "lucide-react";
import { promptLogin } from "./hub";
import { community } from "./community-api";
import { categories } from "./course-categories";
import type { Course } from "./courses";
import { routeProgress, stepTitle, type RouteCourse } from "./route-progress";
import "./route-plaza.css";

type PlazaEntry = {
  id: string;
  title: string;
  description: string;
  category: string;
  owner: string;
  courseCount: number;
  availableSteps: RouteCourse[];
  favoriteCount: number;
  saved: boolean;
  editable: boolean;
};

export function RoutePlaza({
  username,
  accountLoading,
  progress,
  completedRecommendations,
}: {
  username: string;
  accountLoading: boolean;
  progress: (course: Course) => number;
  completedRecommendations: ReadonlySet<string>;
}) {
  const [draft, setDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("");
  const [popular, setPopular] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [entries, setEntries] = useState<PlazaEntry[]>([]);
  const [loaded, setLoaded] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const generation = useRef(0);
  const filters = new URLSearchParams({ q: keyword, category }).toString();
  const requestKey = username + ":" + refresh + ":" + filters;
  const loading = accountLoading || loaded !== requestKey;
  const learning = routeProgress(progress, completedRecommendations);
  // The endpoint returns all matches, newest first. Ties keep that order.
  const visible = entries.filter((item) => !savedOnly || item.saved);
  if (popular) visible.sort((a, b) => b.favoriteCount - a.favoriteCount);
  useEffect(() => setSavedOnly(false), [username]);

  useEffect(() => {
    const token = ++generation.current;
    if (accountLoading) return;
    setSaving(false);
    setLoaded("");
    setError("");
    setMessage("");
    community<PlazaEntry[]>("learning-routes/plaza?" + filters)
      .then((result) => {
        if (token === generation.current) setEntries(result);
      })
      .catch((error) => {
        if (token === generation.current) {
          setEntries([]);
          setError(
            error instanceof Error ? error.message : "无法读取路线广场。",
          );
        }
      })
      .finally(() => {
        if (token === generation.current) setLoaded(requestKey);
      });
    return () => {
      generation.current++;
    };
  }, [filters, requestKey, accountLoading]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setKeyword(draft.trim());
    setRefresh((value) => value + 1);
  }

  async function favorite(entry: PlazaEntry) {
    if (!username) {
      promptLogin();
      return;
    }
    if (saving) return;
    const token = generation.current;
    setSaving(true);
    setMessage("");
    try {
      const result = await community<{
        saved: boolean;
        favoriteCount?: number;
      }>("learning-routes/" + entry.id + "/saved", "PUT", {
        username,
        saved: !entry.saved,
      });
      if (token !== generation.current) return;
      const count = result.favoriteCount;
      setEntries((current) =>
        count === undefined
          ? current.filter((item) => item.id !== entry.id)
          : current.map((item) =>
              item.id === entry.id
                ? { ...item, saved: result.saved, favoriteCount: count }
                : item,
            ),
      );
      setMessage(result.saved ? "已收藏到我的学习路线。" : "已取消收藏。");
    } catch (error) {
      if (token === generation.current)
        setMessage(error instanceof Error ? error.message : "收藏操作未完成。");
    } finally {
      if (token === generation.current) setSaving(false);
    }
  }

  return (
    <section className="routePlaza">
      <a className="backLearn" href="#routes">
        <ArrowLeft />
        学习路线
      </a>
      <div className="plazaHeading">
        <div>
          <h1>学习路线广场</h1>
          <p>找一条别人整理好的学习路线，收藏后按自己的进度学习。</p>
        </div>
        <a href="#my-routes">
          我的学习路线
          <ArrowRight />
        </a>
      </div>
      <form className="plazaFilters" onSubmit={search}>
        <Search aria-hidden="true" />
        <input
          aria-label="搜索路线"
          placeholder="搜名称、目标或作者"
          maxLength={80}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <select
          aria-label="路线分类"
          disabled={saving}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">全部分类</option>
          {categories.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <button className="primary" disabled={saving}>
          搜索
        </button>
      </form>
      <div className="plazaTools">
        <div className="seg" role="group" aria-label="路线排序">
          <button
            aria-pressed={!popular}
            className={!popular ? "on" : ""}
            onClick={() => setPopular(false)}
          >
            最近更新
          </button>
          <button
            aria-pressed={popular}
            className={popular ? "on" : ""}
            onClick={() => setPopular(true)}
          >
            收藏最多
          </button>
        </div>
        {username && (
          <label>
            <input
              type="checkbox"
              checked={savedOnly}
              onChange={(event) => {
                setSavedOnly(event.target.checked);
                setMessage("");
              }}
            />
            只看已收藏
          </label>
        )}
      </div>
      <p role="status" className="plazaStatus">
        {loading
          ? "正在读取公开路线…"
          : error
            ? ""
            : [visible.length + " 条路线", message].filter(Boolean).join(" · ")}
      </p>
      {error && !loading && <p role="alert">{error}</p>}
      {!loading && !error && visible.length === 0 && (
        <p>
          {savedOnly
            ? "没有符合条件的已收藏公开路线。仅通过链接分享的收藏可在「我的学习路线」查看。"
            : keyword || category
              ? "没有符合条件的公开路线。"
              : "广场还没有公开路线。"}
        </p>
      )}
      {!loading && (
        <div className="plazaGrid">
          {visible.map((entry) => (
            <PlazaCard
              key={entry.id}
              entry={entry}
              learning={learning}
              saving={saving}
              onFavorite={() => void favorite(entry)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function PlazaCard({
  entry,
  learning,
  saving,
  onFavorite,
}: {
  entry: PlazaEntry;
  learning: ReturnType<typeof routeProgress>;
  saving: boolean;
  onFavorite: () => void;
}) {
  const { total, finished, next } = learning.summarize(entry.availableSteps);
  const unavailable = entry.courseCount - total;
  const detail = "#custom-route/" + entry.id;
  const started = finished > 0 || (next && learning.percent(next) > 0);
  return (
    <article className="plazaCard">
      <div className="plazaMeta">
        <span>{entry.category}</span>
        <div>
          <small>{entry.favoriteCount} 人收藏</small>
          {!entry.editable && total > 0 && (
            <a href={detail + "/template"}>用作模板</a>
          )}
        </div>
      </div>
      <h2>
        <a href={detail}>{entry.title}</a>
      </h2>
      <small>
        由 {entry.owner} 整理 · {total} 门可学
        {unavailable > 0 && " · " + unavailable + " 门暂不可用"}
      </small>
      {entry.description && (
        <p className="plazaDescription">{entry.description}</p>
      )}
      {total > 0 && (
        <ol className="plazaPreview" aria-label="课程预览">
          {entry.availableSteps.slice(0, 3).map((step, index) => (
            <li key={step.kind + "/" + step.id}>
              {learning.percent(step) === 100 ? (
                <CheckCircle2 aria-label="已完成" />
              ) : (
                <span>{index + 1}</span>
              )}
              <span title={stepTitle(step)}>{stepTitle(step)}</span>
            </li>
          ))}
          {total > 3 && (
            <li>
              <a href={detail}>查看全部 {total} 门课程</a>
            </li>
          )}
        </ol>
      )}
      <div className="plazaProgress">
        {total > 0 ? (
          <>
            <div>
              <span>
                {next
                  ? started
                    ? "学习进度"
                    : "尚未开始"
                  : unavailable
                    ? "可学课程已全部完成"
                    : "路线已完成"}
              </span>
              <span>
                {finished} / {total} 门
              </span>
            </div>
            <progress
              aria-label={entry.title + "学习进度"}
              value={finished}
              max={total}
            />
            {next && started && (
              <small title={stepTitle(next)}>接着学 · {stepTitle(next)}</small>
            )}
          </>
        ) : (
          <p>暂时没有可学课程</p>
        )}
      </div>
      <div className="plazaActions">
        {entry.editable ? (
          <a href={detail}>管理路线</a>
        ) : (
          <button
            aria-pressed={entry.saved}
            disabled={saving}
            onClick={onFavorite}
          >
            <Bookmark
              fill={entry.saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
            {entry.saved ? "取消收藏" : "收藏路线"}
          </button>
        )}
        <a
          className={next ? "primary" : ""}
          href={next ? detail + "/continue" : detail}
        >
          {next ? (started ? "继续学习" : "开始学习") : "查看路线"}
          <ArrowRight aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
