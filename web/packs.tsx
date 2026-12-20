import { VersionDiff, Provenance, Ratings } from "./pack-feedback";
import { studioUrl, studioEnabled } from "./studio-link";
import { useState, useEffect } from "react";
import { community } from "./community-api";
import { AnalysisUsage } from "./analysis-usage";
import {
  courseLink,
  score,
  chapterKey,
  promptLogin,
  type Hub,
  type Pack,
  type Material,
  type Source,
} from "./hub";
import { formatTimecode, timedSource } from "./course-anchor";
import { categories } from "./course-categories";

const date = (ms: number) => new Date(ms).toLocaleDateString("zh-CN");
export function PackTile({
  pack: p,
  hub,
  privateView = false,
}: {
  pack: Pack;
  hub: Hub;
  privateView?: boolean;
}) {
  const m = privateView && p.draft ? p.draft : p.content;
  if (!m) return null;
  const c = hub.sources.find((c) => c.id === p.course);
  const completed = m.chapters.filter(
    (_, i) => hub.me.completed?.[chapterKey(p, i)],
  ).length;
  return (
    <article className="cmTile">
      <div className="cmSpread">
        <span className="cmPill">{c?.category || "原课程不可用"}</span>
        <small>
          {privateView
            ? p.blocked
              ? "已暂停展示"
              : p.live
                ? "已发布 · v" + p.version
                : p.published
                  ? "来源不可用"
                  : "私密草稿"
            : m.ai
              ? "AI 辅助"
              : "手动整理"}
          {m.checked && " · 已校对"}
        </small>
      </div>
      <h3>
        <a href={(privateView ? "#pack-edit/" : "#pack/") + p.id}>{m.title}</a>
      </h3>
      <small>
        {c?.title} · <a href={"#contributor/" + p.owner}>{p.owner}</a>
      </small>
      <p className="cmClip">{m.summary}</p>
      <small>
        {m.chapters.length} 章 · {m.chapters.filter((c) => c.card).length}{" "}
        张卡片 · {m.chapters.filter((c) => c.quiz).length} 道自测
      </small>
      <div className="cmSpread">
        <small>
          {p.uses} 人学习 · {p.saves} 人收藏 · {p.helpful} 人觉得有帮助
          {!!p.quality?.count && <span> · 本版 {p.quality.count} 人评分</span>}
          {!!p.reusable && <span> · {p.reusable} 章可复用</span>}
        </small>
      </div>
      {p.joined && p.live && !privateView && (
        <progress
          aria-label="学习包进度"
          value={completed}
          max={m.chapters.length}
        />
      )}
      <div className="cmActions">
        {privateView ? (
          <>
            <a href={"#pack-edit/" + p.id}>编辑草稿</a>
            {p.live && <a href={"#pack/" + p.id}>查看公开版</a>}
            {p.published && (
              <button
                disabled={hub.busy}
                onClick={() => hub.change("withdraw", { id: p.id })}
              >
                撤回发布
              </button>
            )}
          </>
        ) : (
          <>
            <a className="primary" href={"#pack/" + p.id}>
              {p.joined ? "继续学习" : "预览学习包"}
            </a>
            <button
              aria-pressed={p.saved}
              disabled={hub.busy}
              onClick={() =>
                hub.change("saved", { id: p.id, active: !p.saved })
              }
            >
              {p.saved ? "取消收藏" : "收藏"}
            </button>
          </>
        )}
      </div>
      {privateView && p.suggestions && (
        <details>
          <summary>纠错与补充 · {Object.keys(p.suggestions).length}</summary>
          {Object.entries(p.suggestions).map(([name, s]) => (
            <p key={name}>
              {name} · v{s.version} · {s.kind || "纠错"} ·{" "}
              {s.accepted ? "v" + s.accepted + " 已采纳" : "待处理"}　{s.text}
            </p>
          ))}
        </details>
      )}
    </article>
  );
}

export function PackShelf({ hub, course }: { hub: Hub; course: string }) {
  const list = hub.packs
    .filter((p) => p.live && p.course === course)
    .sort((a, b) => score(b) - score(a));
  return (
    <div className="cm cmShelf">
      <div className="cmSpread">
        <h2>社区学习包 · {list.length}</h2>
        <div className="cmActions">
          {list.length > 0 && <a href={"#packs/" + course}>查看全部</a>}
          <a href={"#ask/" + course}>向这门课提问</a>
          <a href={"#pack-new/" + course}>＋ 贡献学习包</a>
        </div>
      </div>
      {!list.length ? (
        <p>把章节笔记、练习和卡片整理在一起，供其他学习者免费使用。</p>
      ) : (
        <div className="cmGrid">
          {list.slice(0, 3).map((p) => (
            <PackTile key={p.id} hub={hub} pack={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export function PackLibrary({ hub, filter }: { hub: Hub; filter?: string }) {
  const [q, write] = useState(""),
    [cat, choose] = useState(""),
    [order, sort] = useState("精选");
  const source = hub.sources.find((c) => c.id === filter);
  const mine = filter === "mine";
  const list = hub.packs
    .filter((p) => {
      const c = hub.sources.find((c) => c.id === p.course);
      const m = mine ? p.draft : p.content;
      return (
        (mine ? p.own : p.live) &&
        (!source || p.course === source.id) &&
        (filter !== "saved" || p.saved) &&
        (filter !== "joined" || p.joined) &&
        (!cat || c?.category === cat) &&
        [p.owner, c?.title, m?.title, m?.summary]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase())
      );
    })
    .sort((a, b) =>
      order === "最新"
        ? b.updated - a.updated
        : order === "使用最多"
          ? b.uses - a.uses
          : score(b) - score(a),
    );
  return (
    <div className="cm">
      <div className="cmHero">
        <small>CLIPMIND　/　学习包</small>
        <h1>一起整理，一起学</h1>
        <p>先看重点，再用卡片和自测检查掌握程度。免费阅读，无需配置模型。</p>
        <div className="cmActions">
          <a
            className="primary"
            href={"#pack-new" + (source ? "/" + source.id : "")}
          >
            ＋ 制作学习包
          </a>
          <a href="#starter">试学示范包</a>
          {studioEnabled && (
            <a href={studioUrl} target="_blank" rel="noopener">
              从本地视频整理 ↗
            </a>
          )}
        </div>
      </div>
      {mine && hub.user && <AnalysisUsage hub={hub} />}
      <div className="cmTools">
        <div className="cmActions">
          {[
            ["", "全部公开"],
            ["joined", "加入学习"],
            ["saved", "我的收藏"],
            ["mine", "我的贡献"],
          ].map(([k, t]) => (
            <a
              key={t}
              aria-current={(filter || "") === k ? "page" : undefined}
              href={"#packs" + (k ? "/" + k : "")}
            >
              {t}
            </a>
          ))}
        </div>
        <div className="cmActions">
          <input
            aria-label="搜索学习包"
            placeholder="搜索课程、学习包或作者"
            value={q}
            onChange={(e) => write(e.target.value)}
          />
          <select
            aria-label="学习包分类"
            value={cat}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">全部分类</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="学习包排序"
            value={order}
            onChange={(e) => sort(e.target.value)}
          >
            {["精选", "使用最多", "最新"].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
      </div>
      {source && <a href={courseLink(source.id)}>← {source.title}</a>}
      {!hub.user && ["saved", "joined", "mine"].includes(filter || "") ? (
        <button onClick={promptLogin}>登录后查看个人学习包</button>
      ) : !list.length ? (
        <p className="cmEmpty">
          {mine
            ? "暂时没有草稿。可以手动整理，或从字幕和本地视频开始。"
            : "没有符合条件的学习包。"}
        </p>
      ) : (
        <div className="cmGrid">
          {list.map((p) => (
            <PackTile hub={hub} pack={p} privateView={mine} key={p.id} />
          ))}
        </div>
      )}
      {hub.moderator && (
        <div className="cmPanel">
          <h2>学习包审核</h2>
          {hub.packs
            .filter((p) => p.blocked || p.reports)
            .map((p) => (
              <div key={p.id}>
                <details>
                  <summary>
                    {p.content?.title} · {p.blocked ? "暂停展示中" : "待处理"}
                  </summary>
                  {Object.values(p.reports || {}).map((v, i) => (
                    <p key={i}>
                      v{v.version}　{v.text}
                    </p>
                  ))}
                  {p.content && <PackPreview content={p.content} />}
                </details>
                <div className="cmActions">
                  <button
                    onClick={() =>
                      hub.change("moderate", { id: p.id, active: true })
                    }
                  >
                    暂停展示
                  </button>
                  <button
                    onClick={() =>
                      hub.change("moderate", { id: p.id, active: false })
                    }
                  >
                    {p.blocked ? "恢复展示" : "驳回举报"}
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
function Test({
  question,
  solution,
  rate,
}: {
  question: string;
  solution: string;
  rate?: (correct: boolean) => void;
}) {
  const [revealed, show] = useState(false),
    [result, set] = useState<boolean>();
  return (
    <div className="cmTest">
      <strong>章节自测</strong>
      <p>{question}</p>
      {!revealed ? (
        <button onClick={() => show(true)}>想好后核对答案</button>
      ) : (
        <>
          <p>{solution}</p>
          {rate && result === undefined && (
            <div className="cmActions">
              {[true, false].map((ok) => (
                <button
                  key={String(ok)}
                  onClick={() => {
                    rate(ok);
                    set(ok);
                  }}
                >
                  {ok ? "答对了" : "加入错题本"}
                </button>
              ))}
            </div>
          )}
          {result !== undefined && (
            <small>{result ? "已答对" : "已加入错题本"}</small>
          )}
        </>
      )}
    </div>
  );
}
export function PackPreview({
  content: m,
  source,
  hub,
  pack,
}: {
  content: Material;
  source?: Source;
  hub?: Hub;
  pack?: Pack;
}) {
  return (
    <div className="cmPreview">
      <h2>{m.title}</h2>
      <p>{m.summary}</p>
      {m.chapters.map((c, i) => {
        const key = pack ? chapterKey(pack, i) : "";
        const joined = pack?.joined && hub;
        const done = !!hub?.me.completed?.[key];
        const external = source?.url;
        const url = external
          ? timedSource(external, c.second) || external
          : source
            ? courseLink(source.id) +
              (c.lesson === undefined ? "" : "/" + c.lesson)
            : "";
        return (
          <article
            key={i}
            id={pack ? "pack-part-" + i : undefined}
            className="cmChapter"
          >
            <small>
              第 {i + 1} 章 {done && " · 已完成"}
            </small>
            <h3>{c.name}</h3>
            {c.model && (
              <small>
                生成记录 · {c.model} / {c.recipe}
              </small>
            )}
            {c.credit && (
              <small>
                复用自{" "}
                <a href={"#pack/" + c.credit.id}>
                  {c.credit.owner} 的学习包 v{c.credit.version}
                </a>
              </small>
            )}
            {url && (
              <a
                href={url}
                target={external ? "_blank" : undefined}
                rel="noreferrer"
              >
                打开原课
                {external &&
                  c.second != null &&
                  " · " + formatTimecode(c.second)}{" "}
                ↗
              </a>
            )}
            {c.note && <p>{c.note}</p>}
            {c.faq && (
              <p>
                <strong>难点与问答</strong>
                <br />
                {c.faq}
              </p>
            )}
            {c.card && (
              <details>
                <summary>知识卡片　{c.card}</summary>
                <p>{c.answer}</p>
              </details>
            )}
            {c.quiz && (
              <Test
                question={c.quiz}
                solution={c.solution}
                rate={
                  joined
                    ? (ok) => void joined.event("quiz", key, ok)
                    : undefined
                }
              />
            )}
            {c.exercise && (
              <p>
                <strong>动手练习</strong>
                <br />
                {c.exercise}
              </p>
            )}
            {c.resource && (
              <p>
                补充资料　
                {/^https:\/\/[^\s]+$/.test(c.resource) ? (
                  <a href={c.resource} target="_blank" rel="noreferrer">
                    {c.resource}
                  </a>
                ) : (
                  c.resource
                )}
              </p>
            )}
            {joined && !done && (
              <button
                className="primary"
                onClick={() => joined.event("lesson", key)}
              >
                完成本章
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function PackPage({ hub, id }: { hub: Hub; id: string }) {
  useEffect(() => {
    const part = location.hash.split("/")[2];
    if (part)
      document
        .getElementById("pack-part-" + part)
        ?.scrollIntoView({ block: "center" });
  }, [id]);
  const p = hub.packs.find((x) => x.id === id && x.live);
  const [signed, sign] = useState(false);
  const [versions, set] = useState<Material[]>(),
    [index, show] = useState(-1),
    [text, write] = useState(""),
    [status, note] = useState("");
  useEffect(() => {
    set(undefined);
    show(-1);
    write("");
    sign(false);
    note("");
  }, [p?.version]);
  if (!p || !p.content)
    return (
      <p>
        学习包不可见，可能已撤回。<a href="#packs">浏览其他学习包</a>
      </p>
    );
  const source = hub.sources.find((c) => c.id === p.course);
  const m = versions?.[index] ?? p.content;
  const toggle = (key: "saved" | "joined") =>
    hub.change(key, { id, active: !p[key] });
  async function feedback(action: string, kind = "纠错") {
    if (
      await hub.change(action, {
        id,
        text,
        version: p?.version,
        kind,
        signed: action === "suggest" && signed,
      })
    ) {
      sign(false);
      write("");
      note(action === "report" ? "举报已送交审核。" : "建议已发送给作者。");
    }
  }
  return (
    <div className="cm cmReading">
      <a href="#packs">← 学习包广场</a>
      <div className="cmPanel">
        <div className="cmSpread">
          <a href={courseLink(p.course)}>{source?.title}</a>
          <a href={"#contributor/" + p.owner}>由 {p.owner} 整理 →</a>
        </div>
        {p.credit && (
          <small>
            改编自{" "}
            <a href={"#contributor/" + p.credit.owner}>{p.credit.owner}</a>{" "}
            的学习包 v{p.credit.version}
            {hub.packs.some((x) => x.live && x.id === p.credit?.id) && (
              <a href={"#pack/" + p.credit.id}> · 查看原作</a>
            )}
          </small>
        )}
        <p>
          {m.ai ? "AI 辅助" : "手动整理"} ·{" "}
          {m.checked ? "作者已校对" : "未经校对"} · v
          {index < 0 ? p.version : index + 1} · {date(m.at || p.updated)}
        </p>
        <div className="cmActions">
          <button
            aria-pressed={p.joined}
            disabled={hub.busy}
            className="primary"
            onClick={() => toggle("joined")}
          >
            {p.joined ? "退出学习" : "加入我的学习"}
          </button>
          <button
            aria-pressed={p.saved}
            disabled={hub.busy}
            onClick={() => toggle("saved")}
          >
            {p.saved ? "取消收藏" : "收藏学习包"}
          </button>
          {index < 0 && (
            <a href={(p.own ? "#pack-edit/" : "#pack-copy/") + id}>
              {p.own ? "修订草稿" : "创建个人副本"}
            </a>
          )}
          <button
            onClick={async () => {
              try {
                note("");
                const records = await community<Material[]>(
                  "hub/history/" + id,
                );
                if (records.length !== p.version) {
                  await hub.reload();
                  note("内容已更新，请重新查看历史版本。");
                  return;
                }
                set(records);
              } catch {
                note("无法读取历史版本");
              }
            }}
          >
            历史版本
          </button>
        </div>
        <Provenance content={m} pack={p} />
        {status && index >= 0 && <p role="status">{status}</p>}
        {versions && (
          <div className="cmActions">
            {versions.map((_, i) => (
              <button
                key={i}
                aria-pressed={index === i}
                onClick={() => show(i === p.version - 1 ? -1 : i)}
              >
                v{i + 1}
              </button>
            ))}
            <button onClick={() => show(-1)}>返回最新版</button>
          </div>
        )}
        {versions && versions.length > 1 && (
          <VersionDiff key={versions.length} versions={versions} />
        )}
        {index >= 0 ? (
          <p>正在预览历史版本，学习进度只记录在最新版。</p>
        ) : (
          p.joined && (
            <p>
              已加入学习。卡片可在<a href="#practice">复习与错题</a>
              查看，新版本会单独记录进度。
            </p>
          )
        )}
      </div>
      <PackPreview
        key={id + "-" + index + "-" + p.version}
        content={m}
        source={source}
        hub={hub}
        pack={index < 0 ? p : undefined}
      />
      {index < 0 && (
        <div className="cmPanel">
          <Ratings key={p.version} pack={p} hub={hub} />
          <h2>这份学习包有帮助吗？</h2>
          <small>有帮助票数为历次发布累计。</small>
          <div className="cmActions">
            {[1, -1].map((v) => (
              <button
                key={v}
                disabled={p.own || hub.busy}
                aria-pressed={p.vote === v}
                onClick={() =>
                  hub.change("vote", { id, value: p.vote === v ? 0 : v })
                }
              >
                {v === 1 ? "有帮助 " + p.helpful : "没有帮助 " + p.unhelpful}
              </button>
            ))}
          </div>
          {!p.own && (
            <>
              {p.mySuggestion && (
                <p className="mySuggestion">
                  我的{p.mySuggestion.kind || "纠错"} · v
                  {p.mySuggestion.version} ·{" "}
                  {p.mySuggestion.accepted
                    ? "已被 v" + p.mySuggestion.accepted + " 采纳"
                    : "等待作者处理"}
                </p>
              )}
              <textarea
                aria-label="提供纠错或举报理由"
                value={text}
                maxLength={500}
                onChange={(e) => write(e.target.value)}
                placeholder="说明对应章节与具体问题，同一账号再次提交会更新原反馈。"
              />
              <label>
                <input
                  type="checkbox"
                  checked={signed}
                  onChange={(e) => sign(e.target.checked)}
                />
                采纳时允许在公开版本及历史中署名
              </label>
              <small>
                建议原文仅作者和自己可见。默认匿名致谢，举报不会署名。
              </small>
              <div className="cmActions">
                <button
                  disabled={!text.trim() || hub.busy}
                  onClick={() => feedback("suggest", "补充")}
                >
                  提交补充
                </button>
                <button
                  disabled={!text.trim() || hub.busy}
                  onClick={() => feedback("suggest")}
                >
                  提交纠错
                </button>
                <button
                  disabled={!text.trim() || hub.busy}
                  onClick={() => feedback("report")}
                >
                  举报内容
                </button>
              </div>
            </>
          )}
          <p role="status">{status}</p>
        </div>
      )}
    </div>
  );
}
