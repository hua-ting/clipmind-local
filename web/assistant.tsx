import { useEffect, useState, useRef } from "react";
import { community } from "./community-api";
import type { Hub, Turn, Evidence } from "./hub";
import "./assistant.css";
import { defaultAnswer } from "./wing-guide";

export function StudyAssistant({
  hub,
  initial,
}: {
  hub: Hub;
  initial: string;
}) {
  const [scope, choose] = useState(initial || "all");
  const [provider, switchTo] = useState("extract");
  const [models, list] = useState<string[]>([]);
  const [model, select] = useState("");
  const [key, secret] = useState("");
  const [confirmed, consent] = useState(false);
  const [follow, link] = useState(false);
  const [loading, setLoading] = useState(false);
  const [q, ask] = useState("");
  const [current, show] = useState<Turn>();
  const [turns, save] = useState<Record<string, Turn>>({});
  const [error, alert] = useState("");
  const [hint, info] = useState("");
  const requestModels = useRef<AbortController | null>(null);
  const [finding, setFinding] = useState(false);
  useEffect(() => () => requestModels.current?.abort(), []);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    if (hub.user && defaultAnswer() === "ollama") changeProvider("ollama");
  }, [hub.user]);
  const cloud = provider === "deepseek";
  const history = Object.values(turns).sort((a, b) => b.at - a.at);
  const base = "assistant/";
  useEffect(() => {
    let active = true;
    if (hub.user)
      community<Record<string, Turn>>(base + "history")
        .then((r) => {
          if (active) save((old) => ({ ...r, ...old }));
        })
        .catch(() => {
          if (active) alert("未能读取问答历史。");
        });
    return () => {
      active = false;
      pending.current?.abort();
    };
  }, [hub.user]);
  if (!hub.user) return null;
  function changeProvider(v: string) {
    switchTo(v);
    secret("");
    consent(false);
    alert("");
    select(v === "deepseek" ? "deepseek-flash" : "");
    requestModels.current?.abort();
    setFinding(v === "ollama");
    list([]);
    if (v === "ollama") {
      const controller = new AbortController();
      requestModels.current = controller;
      fetch("/api/study/models", { signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) throw Error();
          const items: string[] = (await r.json()).models;
          if (!items.length) throw Error();
          if (controller.signal.aborted) return;
          list(items);
          select((m) => m || items[0]);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            alert("未找到本机模型，请启动 Ollama 或使用原文模式。");
        })
        .finally(() => {
          if (!controller.signal.aborted) setFinding(false);
        });
    }
  }
  async function submit() {
    if (!q.trim() || loading) return;
    setLoading(true);
    alert("");
    info("正在查找相关章节…");
    const controller = new AbortController();
    pending.current = controller;
    const draft: Turn = {
      id: "",
      question: q.trim(),
      answer: "",
      sources: [],
      at: Date.now(),
      scope,
      provider,
      model,
    };
    show(draft);
    let trace = "";
    try {
      const res = await fetch("/api/community/assistant/ask", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-ClipMind": "local",
          ...(cloud ? { "X-Study-Key": key } : {}),
        },
        body: JSON.stringify({
          username: hub.user,
          question: draft.question,
          scope,
          provider,
          model,
          confirmed: cloud && confirmed,
          follow,
        }),
      });
      trace = res.headers.get("X-Request-ID") || "";
      if (!res.ok) throw Error((await res.json()).message);
      const reader = res.body!.getReader(),
        decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        buf += decoder.decode(value, { stream: !done });
        const lines = buf.split("\n");
        buf = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const e = JSON.parse(line.slice(5));
          if (e.type === "problem") throw Error(e.value);
          if (e.type === "evidence") {
            draft.sources = e.value.sources;
            info(e.value.semantic ? "语义与关键词检索" : "当前使用关键词检索");
          }
          if (e.type === "token") draft.answer += e.value;
          if (e.type === "saved") {
            Object.assign(draft, e.value);
            save((old) =>
              Object.fromEntries(
                [draft, ...Object.values(old)]
                  .slice(0, 20)
                  .map((t) => [t.id, t]),
              ),
            );
            ask("");
            link(true);
          }
          show({ ...draft });
        }
        if (done) break;
      }
      if (!draft.id) throw Error("回答中断，请重试。");
    } catch (e) {
      if (controller.signal.aborted) {
        info("已停止接收回答。");
        return;
      }
      const message = e instanceof Error ? e.message : "问答暂时不可用。";
      alert(trace ? message + " 请求编号 " + trace : message);
      info("");
    } finally {
      secret("");
      consent(false);
      setLoading(false);
      pending.current = null;
    }
  }
  const saved = current && !!hub.me.qaCards?.[current.id];
  async function card() {
    try {
      await community(base + "card", "POST", { id: current!.id });
      await hub.reload();
      info("已加入「复习与错题」。");
    } catch (e) {
      alert(e instanceof Error ? e.message : "保存失败");
    }
  }
  async function clear() {
    if (!window.confirm("清空账号问答历史？已保存的卡片会保留。")) return;
    try {
      await community(base + "history", "DELETE");
      save({});
      show(undefined);
      info("");
      link(false);
    } catch {
      alert("暂时无法清空历史。");
    }
  }
  return (
    <div className="cm qa">
      <div className="cmSpread">
        <h1>课程问答</h1>
        <a href="#practice">查看复习卡片 →</a>
      </div>
      <p>默认查原文。模型回答可能有误，请打开出处核对。</p>
      <div className="qaLayout">
        <div>
          <div className="cmPanel">
            <fieldset disabled={loading}>
              <div className="cmFields">
                <label>
                  检索范围
                  <select
                    value={scope}
                    onChange={(e) => {
                      choose(e.target.value);
                      link(false);
                      consent(false);
                      if (e.target.value === "media" && cloud)
                        changeProvider("extract");
                    }}
                  >
                    <option value="all">全部课程与公开学习资料</option>
                    <option value="media">本机录屏 · 字幕与画面</option>
                    {hub.sources.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <details className="qaSettings">
                <summary>
                  高级设置 ·{" "}
                  {cloud
                    ? "DeepSeek 付费文本"
                    : provider === "ollama"
                      ? "本机模型"
                      : "免费原文"}
                </summary>
                <label>
                  回答方式
                  <select
                    value={provider}
                    onChange={(e) => changeProvider(e.target.value)}
                  >
                    <option value="extract">原文摘录 · 无需模型</option>
                    <option value="ollama">本机 Ollama</option>
                    {scope !== "media" && (
                      <option value="deepseek">DeepSeek 文本</option>
                    )}
                  </select>
                </label>
                {provider === "ollama" &&
                  !models.length &&
                  (finding ? (
                    <p role="status">正在查找本机模型…</p>
                  ) : (
                    <div className="cmActions">
                      <button onClick={() => changeProvider("ollama")}>
                        重新检查模型
                      </button>
                      <button onClick={() => changeProvider("extract")}>
                        改用原文摘录
                      </button>
                    </div>
                  ))}
                {(cloud || (provider === "ollama" && models.length > 0)) && (
                  <label>
                    生成模型
                    <select
                      value={model}
                      onChange={(e) => {
                        select(e.target.value);
                        consent(false);
                      }}
                    >
                      {(cloud
                        ? ["deepseek-flash", "deepseek-v4-pro"]
                        : models
                      ).map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                )}
              </details>
              {provider === "ollama" && !finding && !model && (
                <button onClick={() => changeProvider("extract")}>
                  直接查原文
                </button>
              )}
              <label>
                想弄懂什么？
                <textarea
                  rows={3}
                  maxLength={260}
                  placeholder="比如，如何用白纸让杯子的暗面变亮？"
                  value={q}
                  onChange={(e) => {
                    ask(e.target.value);
                    consent(false);
                  }}
                />
              </label>
              {history.some((t) => t.scope === scope) && (
                <label>
                  <input
                    type="checkbox"
                    checked={follow}
                    onChange={(e) => {
                      link(e.target.checked);
                      consent(false);
                    }}
                  />
                  结合这个范围的上一个问题追问
                </label>
              )}
              {cloud && (
                <>
                  <label>
                    DeepSeek API Key
                    <input
                      type="password"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => secret(e.target.value)}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => consent(e.target.checked)}
                    />
                    同意将问题、所选追问上下文和命中的公开材料发送到
                    DeepSeek，可能产生费用
                  </label>
                </>
              )}
              <button
                className="primary"
                disabled={
                  !q.trim() ||
                  (provider !== "extract" && !model) ||
                  (cloud && (!confirmed || !key))
                }
                onClick={submit}
              >
                {loading
                  ? "查找中…"
                  : provider === "extract"
                    ? "查找原文"
                    : "提问"}
              </button>
            </fieldset>
            {loading && (
              <button onClick={() => pending.current?.abort()}>停止接收</button>
            )}
            {error && <p role="alert">{error}</p>}
            {error && provider !== "extract" && !loading && (
              <button onClick={() => changeProvider("extract")}>
                切回免费原文
              </button>
            )}
            <p role="status">{hint}</p>
          </div>
          {current && (
            <section className="cmPanel">
              <small>
                {current.provider === "extract"
                  ? "原文摘录"
                  : current.model + " · AI 辅助"}
              </small>
              <h2>{current.question}</h2>
              <p className="qaAnswer" aria-busy={loading}>
                {current.answer ||
                  (loading ? "正在整理回答…" : "没有完整回答，请重试。")}
              </p>
              {!!current.sources.length && (
                <>
                  <h3>核对来源 · {current.sources.length}</h3>
                  {current.sources.map((s: Evidence, i) => (
                    <a
                      className="qaSource"
                      key={i}
                      href={s.link}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <strong>
                        [{i + 1}] {s.label} ↗
                      </strong>
                      <span>{s.text}</span>
                    </a>
                  ))}
                  <button
                    disabled={loading || !current.id || saved}
                    onClick={card}
                  >
                    {saved ? "已保存为卡片" : "保存为复习卡片"}
                  </button>
                </>
              )}
            </section>
          )}
        </div>
        <aside className="cmPanel">
          <div className="cmSpread">
            <h3>最近问答</h3>
            {history.length > 0 && (
              <button disabled={loading} onClick={clear}>
                清空
              </button>
            )}
          </div>
          <p>账号内保留最近 20 次问答，包含引用片段。</p>
          {!history.length && (
            <p>试着问一个具体问题，例如「怎样用白纸给杯子补光？」</p>
          )}
          {history.map((t) => (
            <button
              key={t.id}
              disabled={loading}
              className="qaHistory"
              aria-pressed={current?.id === t.id}
              onClick={() => {
                show(t);
                info("");
                alert("");
              }}
            >
              {t.question}
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}
