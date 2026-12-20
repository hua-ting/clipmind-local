import { useRef, useState } from "react";
import { BookOpen, Download, X, Play } from "lucide-react";
import { type Frame } from "./replay";
import { type Hit, time } from "./knowledge";
import {
  type Step,
  buildGuide,
  src,
  box,
  offlineGuide,
  markdownGuide,
} from "./guide";
import "./manual.css";

type Props = {
  media: { id: string; title: string; duration: number };
  frames: Frame[];
  subs: Hit[];
  pause: () => void;
  jump: (t: number) => void;
};
export function Manual({ media, frames, subs, pause, jump }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [title, setTitle] = useState(media.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = steps.filter((s) => s.included);
  const invalid =
    !selected.length || !title.trim() || selected.some((s) => !s.label.trim());
  function edit(i: number, patch: Partial<Step>) {
    setSteps((old) => old.map((s, j) => (i === j ? { ...s, ...patch } : s)));
  }
  async function download(html: boolean) {
    setBusy(true);
    setError("");
    try {
      const data = html
        ? await offlineGuide(media.id, title, selected)
        : markdownGuide(media.id, title, selected);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([data], {
          type: (html ? "text/html" : "text/markdown") + ";charset=utf-8",
        }),
      );
      a.download =
        "ClipMind-" +
        title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) +
        (html ? ".html" : ".md");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="primary"
        disabled={!frames.length}
        onClick={() => {
          pause();
          if (!steps.length) setSteps(buildGuide(frames, subs, media.duration));
          dialog.current?.showModal();
        }}
      >
        <BookOpen />
        操作手册
      </button>
      <dialog ref={dialog} className="manual" aria-label="操作手册">
        <div className="manualBar">
          <strong>
            <BookOpen />
            操作手册
          </strong>
          <span>
            {selected.length} / {steps.length} 步
          </span>
          <button disabled={busy || invalid} onClick={() => download(false)}>
            Markdown
          </button>
          <button
            className="primary"
            disabled={busy || invalid}
            onClick={() => download(true)}
          >
            <Download />
            {busy ? "整理中…" : "导出离线 HTML"}
          </button>
          <button aria-label="关闭手册" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="manualBody">
          <input
            className="manualTitle"
            aria-label="手册名称"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
          />
          <p>
            按画面变化分步，摘取每段开头的讲解，最多保留 40
            步。可编辑文字、调整标注或取消勾选。切换素材或刷新前请导出。
          </p>
          <p>
            HTML 内含截图，可离线阅读或打印为 PDF。Markdown
            引用本机图片。分享前请检查画面隐私。
          </p>
          {invalid && (
            <p role="alert">请保留至少一步，并填写手册名称和已选步骤标题。</p>
          )}
          {steps.map((s, i) => (
            <article key={s.frame.at}>
              <div className="manualRow">
                <label>
                  <input
                    type="checkbox"
                    checked={s.included}
                    onChange={(e) => edit(i, { included: e.target.checked })}
                  />
                  步骤 {String(i + 1).padStart(2, "0")}
                </label>
                <button
                  onClick={() => {
                    dialog.current?.close();
                    jump(s.start);
                  }}
                >
                  <Play />
                  回看 {time(s.start)}
                </button>
              </div>
              {s.included ? (
                <div className="manualGrid">
                  <div className="manualShot">
                    <img
                      alt={"第 " + (i + 1) + " 步截图"}
                      loading="lazy"
                      src={src(media.id, s)}
                    />
                    {box(s) && <span style={box(s)} />}
                  </div>
                  <div className="manualFields">
                    <input
                      aria-label={"步骤标题 " + (i + 1)}
                      value={s.label}
                      onChange={(e) => edit(i, { label: e.target.value })}
                    />
                    <textarea
                      aria-label={"步骤说明 " + (i + 1)}
                      value={s.body}
                      onChange={(e) => edit(i, { body: e.target.value })}
                    />
                    <label>
                      标注
                      <select
                        aria-label={"画面标注 " + (i + 1)}
                        value={s.focus}
                        onChange={(e) =>
                          edit(i, { focus: Number(e.target.value) })
                        }
                      >
                        <option value={-1}>无标注</option>
                        {s.frame.lines.map((l, j) => (
                          <option key={j} value={j}>
                            {l.text}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              ) : (
                <p>{s.label} · 已排除</p>
              )}
            </article>
          ))}
        </div>
      </dialog>
    </>
  );
}
