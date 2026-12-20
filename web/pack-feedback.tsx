import { useState } from "react";
import { BookOpen, GitCompare, Star } from "lucide-react";
import type { Hub, Material, Pack, Rating } from "./hub";
import { changes, similarParts } from "./pack-compare";
import "./exchange.css";

export function VersionDiff({ versions }: { versions: Material[] }) {
  const [base, select] = useState(versions.length - 2);
  const [next, set] = useState(versions.length - 1);
  const rows = changes(versions[base], versions[next]);
  return (
    <section className="editionDiff">
      <h3>
        <GitCompare /> 版本对比
      </h3>
      <div className="cmActions">
        <label>
          从
          <select
            aria-label="原版本"
            value={base}
            onChange={(e) => select(+e.target.value)}
          >
            {versions.map(
              (_, i) =>
                i < next && (
                  <option key={i} value={i}>
                    v{i + 1}
                  </option>
                ),
            )}
          </select>
        </label>
        <label>
          到
          <select
            aria-label="新版本"
            value={next}
            onChange={(e) => set(+e.target.value)}
          >
            {versions.map(
              (_, i) =>
                i > base && (
                  <option key={i} value={i}>
                    v{i + 1}
                  </option>
                ),
            )}
          </select>
        </label>
      </div>
      <p role="status">
        {rows.length ? rows.length + " 处变化" : "两版公开内容相同"}
      </p>
      {rows.map((r, i) => (
        <article key={i}>
          <b>{r.field}</b>
          <div>
            <p>
              <small>v{base + 1}</small>
              {r.old || "—"}
            </p>
            <p>
              <small>v{next + 1}</small>
              {r.next || "—"}
            </p>
          </div>
        </article>
      ))}
    </section>
  );
}

export function SimilarNotice({
  content,
  peers,
}: {
  content: Material;
  peers: Pack[];
}) {
  const rows = similarParts(content, peers);
  if (!rows.length) return null;
  return (
    <aside className="similarNote">
      <strong>以下章节可能重复</strong>
      {rows.map((r) => (
        <p key={r.index}>
          第 {r.index + 1} 章与{" "}
          {r.href ? (
            <a href={r.href} target="_blank" rel="noreferrer">
              {r.name} ↗
            </a>
          ) : (
            r.name
          )}{" "}
          {r.score === 1 ? "文字相同" : "文字相似"}
        </p>
      ))}
      <small>
        只检查本次预览及同课公开章节。请核对来源和授权，按需取消勾选重复章节。
      </small>
    </aside>
  );
}

const dimensions = [
  ["clarity", "讲解清晰"],
  ["accuracy", "内容准确"],
  ["practice", "练习实用"],
] as const;
export function Ratings({ pack: p, hub }: { pack: Pack; hub: Hub }) {
  const [input, edit] = useState<Rating>(
    p.myRating || { clarity: 0, accuracy: 0, practice: 0 },
  );
  const [message, tell] = useState("");
  const quality = p.quality;
  async function rate(remove: boolean) {
    if (
      await hub.change("rate", {
        ...input,
        remove,
        id: p.id,
        version: p.version,
      })
    ) {
      tell(remove ? "已撤销本版评分。" : "评分已保存。");
      if (remove) edit({ clarity: 0, accuracy: 0, practice: 0 });
    }
  }
  return (
    <div className="readerRating">
      <h3>读者评分 · v{p.version}</h3>
      <small>
        {quality?.count
          ? quality.count + " 人评价，满分 5 分"
          : "新版本还没有评分"}
      </small>
      <div className="ratingGrid">
        {dimensions.map(([k, name]) => (
          <div key={k}>
            <b>{name}</b>{" "}
            <span>{quality?.count ? quality[k].toFixed(1) : "—"}</span>
            {!p.own && hub.user && (
              <div role="group" aria-label={name}>
                {[1, 2, 3, 4, 5].map((x) => (
                  <button
                    key={x}
                    aria-label={name + " " + x + " 分"}
                    aria-pressed={input[k] === x}
                    disabled={hub.busy}
                    onClick={() => {
                      edit({ ...input, [k]: x });
                      tell("");
                    }}
                  >
                    <Star fill={input[k] >= x ? "currentColor" : "none"} />
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {!p.own && hub.user && (
        <div className="cmActions">
          <button
            disabled={
              hub.busy || !input.clarity || !input.accuracy || !input.practice
            }
            onClick={() => rate(false)}
          >
            {p.myRating ? "更新评分" : "提交评分"}
          </button>
          {p.myRating && (
            <button disabled={hub.busy} onClick={() => rate(true)}>
              撤销评分
            </button>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}

export function Provenance({
  content,
  pack,
}: {
  content: Material;
  pack: Pack;
}) {
  const inherited = new Set(
    content.chapters.flatMap((c) => (c.credit ? [c.credit.owner] : [])),
  );
  if (pack.credit) inherited.add(pack.credit.owner);
  const assisted = content.chapters.filter((c) => c.model);
  return (
    <details className="sourceNote">
      <summary>
        <BookOpen /> 整理来源与贡献者
      </summary>
      <p>
        整理者 <a href={"#contributor/" + pack.owner}>@{pack.owner}</a>　
        {content.checked ? "作者已校对" : "作者尚未标记校对"}
      </p>
      {!!inherited.size && (
        <p>
          改编或复用自{" "}
          {[...inherited].map((n) => (
            <a key={n} href={"#contributor/" + n}>
              @{n}{" "}
            </a>
          ))}
        </p>
      )}
      {content.contributions?.map((c, i) => (
        <p key={i}>
          {c.kind} ·{" "}
          {c.name ? (
            <a href={"#contributor/" + c.name}>@{c.name}</a>
          ) : (
            "匿名学习者"
          )}
        </p>
      ))}
      <small>
        {assisted.length
          ? "含生成记录的章节 " +
            assisted.length +
            " 个，模型与来源标在对应章节。"
          : content.ai
            ? "由作者标注 AI 辅助，未附模型记录。"
            : "作者标注为手动整理。"}{" "}
        校对和评分仅供参考，请结合原课判断。
      </small>
    </details>
  );
}
