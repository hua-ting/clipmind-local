import { categories } from "./course-categories";
import { CourseCommunity, type ShareDraft } from "./community";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, Search } from "lucide-react";
import { community } from "./community-api";
import { Share } from "./share";
import "./recommendations.css";
import { PackShelf } from "./packs";
import { promptLogin, type Hub } from "./hub";

const levels = ["零基础", "入门", "进阶"];
const emptyGuide = { difficulty: "", audience: "", advice: "" };
type StudyGuide = typeof emptyGuide;
function GuideFields({
  value,
  change,
  disabled,
}: {
  value: StudyGuide;
  change: (patch: Partial<StudyGuide>) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="guideFields" disabled={disabled}>
      <legend>给下一个学习者的建议</legend>
      <label>
        课程难度
        <select
          value={value.difficulty}
          onChange={(e) => change({ difficulty: e.target.value })}
        >
          <option value="">暂未标注</option>
          {levels.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        适合人群
        <input
          maxLength={100}
          value={value.audience}
          placeholder="例如，第一次拿手机拍静物的人"
          onChange={(e) => change({ audience: e.target.value })}
        />
      </label>
      <label>
        学习建议
        <textarea
          aria-label="学习建议"
          maxLength={300}
          value={value.advice}
          placeholder="需要准备什么？建议先看哪一段？"
          onChange={(e) => change({ advice: e.target.value })}
        />
      </label>
    </fieldset>
  );
}
const emptyDraft = {
  ...emptyGuide,
  title: "",
  creator: "",
  category: categories[0],
  reason: "",
  url: "",
  confirmedFree: false,
};
type Entry = Omit<typeof emptyDraft, "confirmedFree"> & {
  id: string;
  contributor: string;
  withdrawn: boolean;
  editable: boolean;
};

export function Recommendations({
  hub,
  focus,
  focusNote,
  routeProgress,
}: {
  hub: Hub;
  focus?: string;
  focusNote?: string;
  routeProgress?: {
    routeId: string;
    completed: boolean;
    setComplete: (completed: boolean) => void;
  };
}) {
  const [noteDraft, setNoteDraft] = useState<
    ShareDraft & { recommendationId: string }
  >();
  const [entries, setEntries] = useState<Entry[]>([]);
  const user = hub.user;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const [guide, editGuide] = useState<StudyGuide & { id: string }>();
  const [mine, setMine] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setEntries([]);
    editGuide(undefined);
    if (!user) {
      setMine(false);
      setEditing(false);
      setDraft(emptyDraft);
      setNoteDraft(undefined);
    }
    community<Entry[]>("recommendations")
      .then((results) => {
        if (!active) return;
        setEntries(results);
      })
      .catch(() => {
        if (active) setMessage("无法加载课程推荐，请刷新后重试。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const search = query.trim().toLowerCase();
  const results = entries.filter(
    (entry) =>
      (mine ? entry.editable : !entry.withdrawn) &&
      (!category || entry.category === category) &&
      (!level || entry.difficulty === level) &&
      [
        entry.title,
        entry.creator,
        entry.reason,
        entry.advice,
        entry.audience,
        entry.contributor,
      ].some((value) => value.toLowerCase().includes(search)),
  );
  const detail = focus
    ? entries.find((entry) => entry.id === focus && !entry.withdrawn)
    : undefined;
  const linked = !!detail;
  useEffect(() => {
    if (linked && !focusNote)
      document
        .getElementById("recommended-" + focus)
        ?.scrollIntoView({ block: "center" });
  }, [focus, linked, focusNote]);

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

  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform(async () => {
      const entry = await community<Entry>("recommendations", "POST", draft);
      setEntries((current) => [
        entry,
        ...current.filter((item) => item.id !== entry.id),
      ]);
      setDraft(emptyDraft);
      setEditing(false);
      setQuery("");
      setCategory("");
      setLevel("");
      setMine(false);
      setMessage("课程推荐已发布。");
      void hub.reload();
    });
  }

  function revise(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!guide) return;
    void perform(async () => {
      const updated = await community<Entry>(
        "recommendations/" + guide.id,
        "PUT",
        { guide },
      );
      setEntries((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
      editGuide(undefined);
      setLevel("");
      setQuery("");
      setMessage("学习建议已更新。");
    });
  }
  function visibility(entry: Entry) {
    void perform(async () => {
      const updated = await community<Entry>(
        "recommendations/" + entry.id,
        "PUT",
        { withdrawn: !entry.withdrawn },
      );
      setEntries((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      void hub.reload();
      setMessage(
        updated.withdrawn
          ? "推荐已撤回，可在「我的推荐」重新公开。"
          : "推荐已重新公开。",
      );
    });
  }

  return (
    <div className="recommendations">
      <a className="backLearn" href={focus ? "#recommendations" : "#discover"}>
        <ArrowLeft />
        {focus ? "全部社区推荐" : "发现课程"}
      </a>
      {!focus && (
        <>
          <div className="recommendHeading">
            <div>
              <h1>社区推荐课程</h1>
              <p>浏览学习者推荐的免费课程，费用与开放状态以原站为准。</p>
            </div>
            <button
              className="primary"
              disabled={busy || loading}
              onClick={() => {
                setEditing(true);
                if (!user) promptLogin();
              }}
            >
              推荐课程
            </button>
          </div>
          {user && editing && (
            <form className="recommendForm" onSubmit={publish}>
              <label>
                课程名称
                <input
                  disabled={busy}
                  required
                  maxLength={80}
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                />
              </label>
              <label>
                原作者或机构
                <input
                  disabled={busy}
                  required
                  maxLength={60}
                  value={draft.creator}
                  onChange={(e) =>
                    setDraft({ ...draft, creator: e.target.value })
                  }
                />
              </label>
              <label>
                原课程链接
                <input
                  disabled={busy}
                  required
                  type="url"
                  maxLength={1200}
                  placeholder="https://…"
                  value={draft.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                />
              </label>
              <label>
                分类
                <select
                  disabled={busy}
                  value={draft.category}
                  onChange={(e) =>
                    setDraft({ ...draft, category: e.target.value })
                  }
                >
                  {categories.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                为什么值得学
                <textarea
                  disabled={busy}
                  required
                  maxLength={400}
                  placeholder="适合谁？学完能做什么？"
                  value={draft.reason}
                  onChange={(e) =>
                    setDraft({ ...draft, reason: e.target.value })
                  }
                />
              </label>
              <GuideFields
                value={draft}
                disabled={busy}
                change={(patch) => setDraft({ ...draft, ...patch })}
              />
              <label className="recommendCheck">
                <input
                  disabled={busy}
                  type="checkbox"
                  required
                  checked={draft.confirmedFree}
                  onChange={(e) =>
                    setDraft({ ...draft, confirmedFree: e.target.checked })
                  }
                />
                我确认原站可免费学习这门课程
              </label>
              <div className="recommendActions">
                <button className="primary" disabled={busy}>
                  发布推荐
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  取消
                </button>
              </div>
            </form>
          )}
          <p role="status">{message || (loading ? "正在读取课程推荐…" : "")}</p>
          <div className="recommendFilters">
            <label className="recommendSearch">
              <Search aria-hidden="true" />
              <input
                aria-label="搜索推荐课程"
                value={query}
                placeholder="搜索课程、人群或学习建议"
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="推荐课程分类"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">全部分类</option>
              {categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <select
              aria-label="按难度筛选"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            >
              <option value="">全部难度</option>
              {levels.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {user && (
              <label>
                <input
                  type="checkbox"
                  checked={mine}
                  onChange={(e) => setMine(e.target.checked)}
                />{" "}
                我的推荐
              </label>
            )}
          </div>
        </>
      )}
      {focus && message && <p role="status">{message}</p>}
      {focus && loading && <p role="status">正在读取课程推荐…</p>}
      {focus && !loading && !linked && <p>链接所指的推荐不可见。</p>}
      {!focus && !loading && !results.length && (
        <p>
          {entries.length
            ? "没有符合条件的推荐。"
            : "还没有课程推荐。欢迎分享你学过的免费课程。"}
        </p>
      )}
      <div className={focus ? "recommendDetail" : "recommendGrid"}>
        {(focus ? (detail ? [detail] : []) : results).map((entry) => (
          <article
            id={"recommended-" + entry.id}
            key={entry.id}
            className={
              "recommendedCourse" + (entry.id === focus ? " linkedNote" : "")
            }
          >
            <small>
              {entry.category}
              {entry.difficulty && (
                <span className="levelLeaf">{entry.difficulty}</span>
              )}
              {entry.withdrawn ? " · 已撤回" : ""}
            </small>
            {focus ? <h1>{entry.title}</h1> : <h2>{entry.title}</h2>}
            <p>
              原作者　{entry.creator} · {new URL(entry.url).hostname}
            </p>
            <p className="recommendReason">{entry.reason}</p>
            {entry.editable && guide?.id === entry.id ? (
              <form className="recommendForm" onSubmit={revise}>
                <GuideFields
                  value={guide}
                  disabled={busy}
                  change={(patch) => editGuide({ ...guide, ...patch })}
                />
                <div className="recommendActions">
                  <button className="primary" disabled={busy}>
                    保存学习建议
                  </button>
                  <button type="button" onClick={() => editGuide(undefined)}>
                    取消
                  </button>
                </div>
              </form>
            ) : (
              (entry.audience || entry.advice) && (
                <dl className="studyGuide">
                  {entry.audience && (
                    <>
                      <dt>适合</dt>
                      <dd>{entry.audience}</dd>
                    </>
                  )}
                  {entry.advice && (
                    <>
                      <dt>建议</dt>
                      <dd>{entry.advice}</dd>
                    </>
                  )}
                </dl>
              )
            )}
            <p>
              <small>
                由{" "}
                <a href={"#contributor/" + entry.contributor}>
                  {entry.contributor}
                </a>{" "}
                推荐
              </small>
            </p>
            <div className="recommendActions">
              <a href={entry.url} target="_blank" rel="noopener noreferrer">
                前往原站
                <ArrowUpRight aria-hidden="true" />
              </a>
              {!focus && !entry.withdrawn && (
                <a href={"#recommendations/" + entry.id}>学习笔记</a>
              )}
              {!entry.withdrawn && (
                <Share
                  label="分享推荐"
                  title={entry.title}
                  path={"recommendations/" + entry.id}
                  lines={[
                    "原作者 · " + entry.creator,
                    entry.reason,
                    entry.difficulty,
                    entry.audience && "适合 " + entry.audience,
                    entry.advice,
                    entry.url,
                  ].filter(Boolean)}
                />
              )}
              {entry.editable && guide?.id !== entry.id && (
                <button
                  disabled={busy}
                  onClick={() =>
                    editGuide({
                      id: entry.id,
                      difficulty: entry.difficulty,
                      audience: entry.audience,
                      advice: entry.advice,
                    })
                  }
                >
                  编辑学习建议
                </button>
              )}
              {entry.editable && (
                <button disabled={busy} onClick={() => visibility(entry)}>
                  {entry.withdrawn ? "重新公开" : "撤回推荐"}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {detail && routeProgress && (
        <section className="customProgress">
          <div>
            <a href={"#custom-route/" + routeProgress.routeId}>
              返回自定义路线
            </a>
            <p>
              {routeProgress.completed
                ? "这门推荐课程已完成。"
                : "在原站学完后，可以手动记录完成。"}
            </p>
          </div>
          <div className="customActions">
            {routeProgress.completed ? (
              <button onClick={() => routeProgress.setComplete(false)}>
                取消完成
              </button>
            ) : (
              <button onClick={() => routeProgress.setComplete(true)}>
                标记完成
              </button>
            )}
            {routeProgress.completed && (
              <a
                className="primary"
                href={"#custom-route/" + routeProgress.routeId + "/continue"}
              >
                继续路线
              </a>
            )}
          </div>
        </section>
      )}
      {detail && (
        <>
          <PackShelf hub={hub} course={"external-" + detail.id} />
          <CourseCommunity
            key={detail.id + "/" + user}
            user={user}
            course={{
              id: "external-" + detail.id,
              title: detail.title,
              chapters: ["整门课程"],
              recommendation: { id: detail.id, url: detail.url },
            }}
            focusNote={focusNote}
            draft={
              noteDraft?.recommendationId === detail.id ? noteDraft : undefined
            }
            onDraft={(draft) =>
              setNoteDraft(
                draft ? { ...draft, recommendationId: detail.id } : undefined,
              )
            }
          />
        </>
      )}
    </div>
  );
}
