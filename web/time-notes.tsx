import { useEffect, useState } from "react";
import { BookmarkPlus, Pencil, Trash2, Play } from "lucide-react";
import { time } from "./knowledge";

type Pin = { key: string; at: number; text: string };
function read(key: string): Pin[] {
  const list = JSON.parse(localStorage.getItem(key) || "[]");
  if (
    !Array.isArray(list) ||
    list.some(
      (p) =>
        !p ||
        typeof p.key !== "string" ||
        !Number.isFinite(p.at) ||
        p.at < 0 ||
        typeof p.text !== "string",
    )
  )
    throw Error();
  return list;
}
export function TimeNotes({
  id,
  now,
  seek,
  capture,
}: {
  id: string;
  now: number;
  seek: (t: number, play: boolean) => void;
  capture: () => number;
}) {
  const storage = "clipmind.timestamps." + id;
  const [pins, set] = useState<Pin[]>([]),
    [draft, edit] = useState<Pin>(),
    [error, warn] = useState("");
  const active = pins.findLastIndex((p) => p.at <= now + 0.02);
  useEffect(() => {
    function load() {
      try {
        set(read(storage));
        warn("");
      } catch {
        warn("无法读取本机笔记，请检查浏览器存储。");
      }
    }
    load();
    function refresh(e: StorageEvent) {
      if (e.key === storage) load();
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [storage]);
  function save(pin: Pin, remove = false) {
    try {
      const all = read(storage);
      const previous = all.find((p) => p.key === pin.key);
      if (
        pin.key &&
        (!previous ||
          pins.find((p) => p.key === pin.key)?.text !== previous.text)
      ) {
        warn("这条笔记已在其他页面更改，请重新打开。");
        set(all);
        return;
      }
      const next = all.filter((p) => p.key !== pin.key);
      if (!remove)
        next.push({
          ...pin,
          text: pin.text.trim(),
          key: pin.key || Date.now().toString(),
        });
      next.sort((a, b) => a.at - b.at);
      localStorage.setItem(storage, JSON.stringify(next));
      set(next);
      edit(undefined);
      warn("");
    } catch {
      warn("笔记未保存，请检查浏览器存储空间。");
    }
  }
  return (
    <section className="timeNotes">
      <div>
        <h3>时间点笔记</h3>
        <button
          disabled={!!draft}
          onClick={() => edit({ at: capture(), key: "", text: "" })}
        >
          <BookmarkPlus />在 {time(now)} 记一笔
        </button>
      </div>
      <small>仅保存在此浏览器。点击时间回放原片。</small>
      {draft && (
        <div className="timeEdit">
          <label>
            {time(draft.at)} · {draft.key ? "修改笔记" : "记录这一刻"}
            <textarea
              autoFocus
              maxLength={1500}
              rows={3}
              value={draft.text}
              onChange={(e) => edit({ ...draft, text: e.target.value })}
            />
          </label>
          <div>
            <button
              onClick={() => {
                edit(undefined);
                warn("");
              }}
            >
              取消
            </button>
            <button
              className="primary"
              disabled={!draft.text.trim()}
              onClick={() => save(draft)}
            >
              保存笔记
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {pins.map((pin, i) => (
        <div
          className="timePin"
          key={pin.key}
          aria-current={i === active ? "time" : undefined}
        >
          <button onClick={() => seek(pin.at, true)}>
            <Play />
            {time(pin.at)}
          </button>
          <p>{pin.text}</p>
          <button
            disabled={!!draft}
            aria-label="编辑时间点笔记"
            onClick={() => {
              capture();
              edit(pin);
            }}
          >
            <Pencil />
          </button>
          <button
            disabled={!!draft}
            aria-label="删除时间点笔记"
            onClick={() => {
              if (window.confirm("删除这条时间点笔记？")) save(pin, true);
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </section>
  );
}
