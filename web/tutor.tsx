import { useState, useRef } from "react";
import { Sparkles, X } from "lucide-react";
import "./tutor.css";
type Part = { name: string; text: string; link: string };
type Note = {
  corrected?: boolean;
  summary: string;
  practice: string;
  model: string;
  excerpt: string;
};
type Props = {
  parts: Part[];
  scope: string;
  onOpen?: () => void;
  onShare?: (chapter: number, summary: string) => void;
};
function Recall({ note }: { note: Note }) {
  const lines = note.excerpt
    .split(/[。！？\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
  const sentence =
    lines.find((l) => l.length >= 12 && l.length <= 115 && /[，,]/.test(l)) ||
    lines.find((l) => l.length >= 10 && l.length <= 115);
  if (!sentence) return null;
  const comma = Math.max(sentence.lastIndexOf("，"), sentence.lastIndexOf(","));
  const split =
    comma > 1 && comma < sentence.length - 3
      ? comma + 1
      : Math.ceil(sentence.length * 0.55);
  return (
    <details className="recall">
      <summary>原文填空 · {sentence.slice(0, split)}＿＿＿</summary>
      <p>原文后半句　{sentence.slice(split)}</p>
    </details>
  );
}
export function Tutor({ parts, scope, onOpen, onShare }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, pick] = useState(0);
  const [models, list] = useState<string[]>([]);
  const [model, select] = useState("");
  const [cloud, switchCloud] = useState(false);
  const [secret, enter] = useState("");
  const [consent, confirm] = useState(false);
  const [draft, edit] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [state, info] = useState("");
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const key = "clipmind.notes.1." + scope;
  const part = parts[index];
  const note = notes[part?.link];
  async function refresh() {
    info("正在检查本机模型…");
    try {
      const r = await fetch("/api/study/models");
      const data = await r.json();
      if (!r.ok) throw Error(data.message);
      list(data.models);
      select(data.models[0] || "");
      info(
        data.models.length
          ? "通过本机 Ollama 生成，不调用 DeepSeek。"
          : "未找到已安装的本地模型。",
      );
    } catch {
      list([]);
      select("");
      info("未连接到 Ollama，请启动本机服务后刷新。");
    }
  }
  function change(i: number) {
    pick(i);
    edit(parts[i]?.text || "");
    confirm(false);
    warn("");
  }
  function open() {
    onOpen?.();
    switchCloud(false);
    enter("");
    change(0);
    try {
      setNotes(JSON.parse(localStorage.getItem(key) || "{}") || {});
    } catch {
      warn("当前浏览器无法读取已存笔记。");
    }
    dialog.current?.showModal();
    refresh();
  }
  function save(next: Record<string, Note>) {
    setNotes(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      warn("浏览器无法保存，请先复制内容。");
    }
  }
  async function generate() {
    const text = draft.trim();
    wait(true);
    warn("");
    confirm(false);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-ClipMind": "local",
    };
    if (cloud) headers["X-Study-Key"] = secret.trim();
    enter("");
    try {
      const r = await fetch("/api/study/notes", {
        method: "POST",
        headers,
        body: JSON.stringify({
          text,
          model: cloud ? "deepseek-flash" : model,
          provider: cloud ? "deepseek" : "ollama",
          confirmed: cloud && consent,
        }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.message || "生成失败，请稍后再试。");
      save({ ...notes, [part.link]: { ...data, excerpt: text } });
    } catch (e) {
      warn(e instanceof Error ? e.message : "连接失败，请检查本机服务。");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        className="askNotes"
        onClick={open}
        disabled={!parts.length || busy}
      >
        <Sparkles />
        AI 笔记
      </button>
      <dialog
        className="tutor"
        aria-label="AI 笔记"
        ref={dialog}
        onClose={() => {
          enter("");
          confirm(false);
        }}
      >
        <div className="tutorTop">
          <h2>AI 笔记</h2>
          <button aria-label="关闭笔记" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>每次整理一节。笔记和本次选文保存在当前浏览器，请核对原文。</p>
        <select
          aria-label="选择章节"
          disabled={busy}
          value={index}
          onChange={(e) => change(Number(e.target.value))}
        >
          {parts.map((p, i) => (
            <option key={p.link} value={i}>
              {notes[p.link] ? "✓ " : ""}
              {p.name}
            </option>
          ))}
        </select>
        {note && (
          <div className="studyNote">
            <strong>生成依据 · {note.model}</strong>
            <p className="noteSource">{note.excerpt}</p>
            <strong>
              {note.corrected ? "已编辑摘要" : "AI 摘要 · 可能有误，请对照选文"}
            </strong>
            <p>{note.summary}</p>
            <details key={part.link + note.summary}>
              <summary>修改摘要</summary>
              <textarea aria-label="修订摘要" defaultValue={note.summary} />
              <button
                disabled={busy}
                onClick={(e) => {
                  const value = e.currentTarget.parentElement
                    ?.querySelector("textarea")
                    ?.value.trim();
                  if (value)
                    save({
                      ...notes,
                      [part.link]: { ...note, summary: value, corrected: true },
                    });
                }}
              >
                保存修订
              </button>
            </details>
            <Recall key={part.link} note={note} />
            {/[？?]$/.test(note.practice.trim()) && (
              <>
                <strong>AI 思考题</strong>
                <p>{note.practice}</p>
              </>
            )}
            <div className="tutorTop">
              <a
                href={part.link}
                onClick={() => {
                  dialog.current?.close();
                  if (part.link === location.pathname + location.search)
                    location.reload();
                }}
              >
                回到原文 ↗
              </a>
              <button
                disabled={busy}
                onClick={() => {
                  const next = { ...notes };
                  delete next[part.link];
                  save(next);
                }}
              >
                删除本节笔记
              </button>
              {onShare && (
                <button
                  disabled={busy}
                  onClick={() => {
                    dialog.current?.close();
                    onShare(index, note.summary);
                  }}
                >
                  准备发布摘要
                </button>
              )}
            </div>
          </div>
        )}
        <fieldset disabled={busy}>
          <label>
            发送前核对选文 · {draft.length} / 2200 字
            <textarea
              aria-label="发送内容"
              value={draft}
              onChange={(e) => {
                edit(e.target.value);
                confirm(false);
              }}
            />
          </label>
          <select
            aria-label="分析服务"
            value={cloud ? "cloud" : "local"}
            onChange={(e) => {
              switchCloud(e.target.value === "cloud");
              enter("");
              confirm(false);
              warn("");
            }}
          >
            <option value="local">本机 Ollama</option>
            <option value="cloud">DeepSeek Flash · 云端</option>
          </select>
          {cloud ? (
            <>
              <input
                aria-label="DeepSeek API Key"
                type="password"
                autoComplete="off"
                placeholder="本次使用的 DeepSeek API Key"
                value={secret}
                onChange={(e) => enter(e.target.value)}
              />
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => confirm(e.target.checked)}
                />{" "}
                我确认将上方文字通过本机服务发给 DeepSeek，可能产生 API
                费用。密钥仅用于本次请求。
              </label>
            </>
          ) : (
            <>
              <div className="tutorTop">
                {models.length > 0 && (
                  <select
                    aria-label="本机模型"
                    value={model}
                    onChange={(e) => select(e.target.value)}
                  >
                    {models.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                )}
                <button onClick={refresh}>刷新模型</button>
              </div>
              <p>{state}</p>
            </>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button
          className="primary"
          disabled={
            busy ||
            !draft.trim() ||
            draft.length > 2200 ||
            (cloud ? !consent || !secret.trim() : !model)
          }
          onClick={generate}
        >
          {busy ? "正在生成…" : note ? "重新生成并替换" : "生成本节笔记"}
        </button>
      </dialog>
    </>
  );
}
