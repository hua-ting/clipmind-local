import { SkipToContent } from "./ui";
import "./travel.css";
import { useTransfers } from "./transfers";
import { Tutor } from "./tutor";
import { remember, LocalResume } from "./positions";
import { Manual } from "./manual";
import { useState as state, useEffect as effect, useRef, useMemo } from "react";
import {
  Search,
  Plus,
  Library,
  CircleHelp,
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Code2,
  Download,
  Play,
  ChevronRight,
  ArrowRight,
  AudioLines,
  Check,
  UploadCloud,
  X,
  Clock3,
  GalleryVerticalEnd,
} from "lucide-react";
import { Frame, revisions, diff } from "./replay";
import type { Segment } from "./hub";
import { ReadingLight } from "./light";
import { TimeNotes } from "./time-notes";
import { Wordmark, Dialog } from "./edition";

type Media = {
  id: string;
  title: string;
  source: string;
  status: string;
  progress: number;
  frames: number[];
  count: number;
  duration: number;
  screens: number;
  codeAt?: number;
  timing: Record<string, number>;
  ocrSeconds: number;
};
import { type Hit, notes, evidence, markdown, time } from "./knowledge";
type Task = {
  driver: string;
  online: boolean;
  jobs: { id: string; state: string; attempt: number; error: string }[];
};
const url = (id: string) => "/api/media/" + id;
const title = (m: Media) => m.title;
const ready = (m: Media) => ["READY", "OCR"].includes(m.status);
const phases: Record<string, string> = {
  QUEUED: "已排队",
  RETRY: "等待重试",
  AUDIO: "提取音频",
  ASR: "转写语音",
  INDEX: "构建索引",
  OCR: "识别画面",
  FRAMES: "抽取画面",
  FAILED: "处理失败",
  READY: "已完成",
};
async function api(path: string, opts?: RequestInit) {
  const r = await fetch("/api/" + path, opts);
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).message ||
        "请求未完成，请查看本地服务日志",
    );
  return r.json();
}
function Wave() {
  return (
    <div className="wave">
      {Array.from({ length: 48 }, (_, i) => (
        <i
          key={i}
          style={{
            height:
              6 + Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.16)) * 53 + "%",
          }}
        />
      ))}
    </div>
  );
}
export function Studio({
  onPack,
}: {
  onPack: (parts: Segment[]) => Promise<void>;
}) {
  const [guide, showGuide] = state(false);
  const [sending, send] = state(false);
  const linked =
    new URLSearchParams(location.search).get("from") === "learning";
  async function prepareMaterial(parts: Segment[]) {
    send(true);
    try {
      await onPack(parts);
    } catch {
      tell("无法打开学习包编辑器，请检查本机服务再重试。");
      send(false);
    }
  }

  const [media, setMedia] = state<Media[]>([]),
    [task, setTask] = state<Task>(),
    [view, setView] = state(
      location.hash === "#work/tasks" ? "tasks" : "library",
    ),
    [type, setType] = state("全部");
  const [q, setQ] = state(""),
    [source, setSource] = state("all"),
    [hits, setHits] = state<Hit[]>([]),
    [msg, tell] = state("");
  const [id, setId] = state(""),
    [tab, setTab] = state("字幕"),
    [now, setNow] = state(0),
    [subs, setSubs] = state<Hit[]>([]),
    [frames, setFrames] = state<Frame[]>([]);
  const [drag, setDrag] = state(false),
    file = useRef<HTMLInputElement>(null),
    video = useRef<HTMLMediaElement | null>(null),
    seq = useRef(0),
    seekTo = useRef(0),
    autoplay = useRef(false);
  const active = media.find((m) => m.id === id),
    items = media.filter(ready);

  const [clips, setClips] = state<Hit[]>([]);
  const [question, setQuestion] = state("");
  const [playing, setPlaying] = state(-1);
  const chapters = useMemo(
    () => (active ? notes(active, subs, frames) : []),
    [active, subs, frames],
  );
  const initial = useRef(true);
  effect(() => {
    if (!media.length || !initial.current) return;
    initial.current = false;
    const params = new URLSearchParams(location.search);
    const m = items.find((m) => m.id === params.get("media"));
    if (m && location.hash !== "#work/tasks")
      open(
        m.id,
        Math.max(0, Math.min(m.duration, Number(params.get("t")) || 0)),
      );
  }, [media]);
  function playClip(i: number) {
    const h = clips[i];
    if (!h) {
      video.current?.pause();
      setPlaying(-1);
      return;
    }
    open(h.id, h.start, "摘录", true);
    setPlaying(i);
  }
  function advance(v: HTMLVideoElement) {
    const h = clips[playing];
    if (h && h.id === id && !v.seeking && (v.ended || v.currentTime >= h.end))
      playClip(playing + 1);
  }
  function pack(list: Hit[], ai: boolean, prompt = "") {
    const text = markdown(list, media, prompt, ai);
    if (ai && navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() =>
          tell("已复制问题、摘录与回放链接，可粘贴到 AI。请先检查敏感信息。"),
        )
        .catch(() => tell("剪贴板不可用，请下载 Markdown。"));
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    a.download = "ClipMind-摘录.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const same = (a: Hit, b: Hit) => a.id === b.id && a.start === b.start;
  function save(h: Hit) {
    const exists = clips.some((c) => same(c, h));
    return (
      <button
        className="save"
        onClick={() => {
          setPlaying(-1);
          setClips(
            exists
              ? clips.filter((c) => !same(c, h))
              : [
                  ...clips,
                  {
                    ...h,
                    end:
                      h.end > h.start
                        ? h.end
                        : Math.min(
                            h.start + 10,
                            media.find((m) => m.id === h.id)!.duration,
                          ),
                  },
                ],
          );
        }}
      >
        {exists ? <Check /> : <Plus />}
        {exists ? "已摘录" : "加入摘录"}
      </button>
    );
  }
  const rev = useMemo(() => revisions(frames), [frames]);
  const vi = Math.max(
      0,
      rev.findLastIndex((v) => v.at <= now + 0.1),
    ),
    cur = rev[vi],
    prev = rev[vi - 1];
  const line = subs.findLastIndex((s) => s.start <= now + 0.06),
    shot = frames.findLastIndex((s) => s.at <= now + 0.06);
  async function refresh() {
    try {
      setMedia(await api("media"));
      setTask(await api("tasks"));
    } catch (e) {
      tell(String(e));
    }
  }
  effect(() => {
    refresh();
    const timer = setInterval(
      refresh,
      view === "tasks" ||
        media.some((m) => !["READY", "FAILED"].includes(m.status))
        ? 2000
        : 15000,
    );
    return () => clearInterval(timer);
  }, [view, media.some((m) => !["READY", "FAILED"].includes(m.status))]);
  effect(() => {
    if (!id) return;
    let ok = true;
    setFrames([]);
    setSubs([]);
    api("media/" + id + "/transcript")
      .then((d) => {
        if (ok) setSubs(d.segments);
      })
      .catch((e) => tell(e.message));
    if (active?.screens)
      api("media/" + id + "/screen")
        .then((d) => {
          if (ok) {
            setFrames(d.rows);
            if (revisions(d.rows).length < 2)
              setTab((t) => (t === "代码" ? "画面" : t));
          }
        })
        .catch((e) => tell(e.message));
    return () => {
      ok = false;
    };
  }, [id, active?.screens]);
  effect(() => {
    const box = document.querySelector(".scroll");
    const el = box?.querySelector<HTMLElement>(".current");
    if (box && el && (tab === "字幕" || tab === "画面"))
      box.scrollTop = el.offsetTop - box.clientHeight * 0.32;
  }, [line, shot, tab]);
  function go(next: string) {
    if (next === "library" || next === "tasks") {
      history.replaceState(
        history.state,
        "",
        location.pathname +
          (linked ? "?from=learning" : "") +
          (next === "tasks" ? "#work/tasks" : "#work"),
      );
    }
    seq.current++;
    setPlaying(-1);
    setView(next);
    tell("");
    setId("");
    setQ("");
    setHits([]);
    setSource("all");
    window.scrollTo(0, 0);
  }
  function seek(t: number, play = false) {
    setPlaying(-1);
    seekTo.current = t;
    setNow(t);
    autoplay.current = play;
    if (video.current) {
      video.current.currentTime = t;
      if (play) video.current.play().catch(() => {});
    }
  }
  function open(key: string, t = 0, mode = "字幕", play = false) {
    seq.current++;
    tell("");
    setPlaying(-1);
    setTab(mode);
    setView("studio");
    if (key === id) seek(t, play);
    else {
      seekTo.current = t;
      autoplay.current = play;
      setNow(t);
      setId(key);
    }
  }
  async function search(text = q, src = source) {
    if (!text.trim()) return;
    const run = ++seq.current;
    setQ(text);
    setSource(src);
    tell("正在检索…");
    try {
      let data: Hit[] = await api(
        "search?" +
          new URLSearchParams({ q: text, source: src === "ask" ? "all" : src }),
      );
      if (seq.current !== run) return;

      if (src === "ask") {
        const docs = new Map();
        await Promise.all(
          [...new Set(data.filter((h) => h.score >= 0.5).map((h) => h.id))]
            .slice(0, 6)
            .map(async (key) => {
              const m = items.find((x) => x.id === key);
              if (!m) return;
              const [t, f] = await Promise.all([
                api("media/" + key + "/transcript"),
                m.screens ? api("media/" + key + "/screen") : { rows: [] },
              ]);
              docs.set(key, {
                subs: t.segments,
                frames: f.rows,
                duration: m.duration,
              });
            }),
        );
        if (seq.current !== run) return;
        data = evidence(text, data, docs);
      }
      setQuestion(text);
      setHits(data);
      if (!data.length) {
        tell(
          src === "ask"
            ? "原片证据不足，请补充视频中的关键词或切换到普通搜索。"
            : "没有匹配的片段，请缩短关键词或切换来源。",
        );
        setView("library");
        setId("");
        return;
      }
      open(data[0].id, data[0].start, src === "ask" ? "证据" : "结果");
      if (data[0].score < 0.32) tell("匹配度较低，请核对原片。");
    } catch (e) {
      if (seq.current === run) tell(String(e));
    }
  }
  const transfers = useTransfers((name, id) => {
    tell(name + (media.some((m) => m.id === id) ? " 已在媒体库中" : " 已导入"));
    refresh();
  });
  function upload(files: File[]) {
    if (!files.length) return;
    go("tasks");
    transfers.add(files);
  }
  function download() {
    if (!active) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          "# " +
            title(active) +
            "\n\n" +
            active.source +
            " · 自动字幕\n\n" +
            subs.map((s) => "- [" + time(s.start) + "] " + s.text).join("\n"),
        ],
        { type: "text/markdown" },
      ),
    );
    a.download = title(active) + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const jobs = media.filter((m) => m.status !== "READY").length;
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        upload([...e.dataTransfer.files]);
      }}
    >
      {drag && (
        <div className="drop" onDragLeave={() => setDrag(false)}>
          <UploadCloud />
          松开导入媒体
        </div>
      )}
      <SkipToContent />
      <header>
        <div className="wrap top">
          <button
            className="brand"
            onClick={() => go("library")}
            aria-label="本地工作台首页"
          >
            <Wordmark />
            <span>工作台</span>
          </button>
          <nav aria-label="工作台导航">
            {["媒体库", "任务中心"].map((s, i) => (
              <button
                key={s}
                aria-current={(view === "tasks") === !!i ? "page" : undefined}
                className={(view === "tasks") === !!i ? "on" : ""}
                onClick={() => go(i ? "tasks" : "library")}
              >
                {i ? <Activity /> : <Library />}
                {s}
                {i > 0 &&
                  jobs + transfers.count > 0 &&
                  " · " + (jobs + transfers.count)}
              </button>
            ))}
          </nav>
          <div className="studioTools">
            {linked && history.length === 1 && !transfers.count ? (
              <button
                className="studioReturn"
                onClick={() => {
                  window.close();
                  window.setTimeout(() => location.replace("/#discover"), 320);
                }}
              >
                <ArrowLeft />
                返回学习页
              </button>
            ) : (
              <a
                className="studioReturn"
                href="/#discover"
                target={transfers.count ? "_blank" : undefined}
                rel="noopener"
              >
                学习平台 <ArrowUpRight />
              </a>
            )}
            <button
              aria-label="工作台使用指南"
              title="工作台使用指南"
              onClick={() => showGuide(true)}
            >
              <CircleHelp />
            </button>
            <ReadingLight />
          </div>
          <input
            ref={file}
            type="file"
            multiple
            hidden
            accept=".mp4,.mp3,.m4a"
            onChange={(e) => {
              upload([...(e.target.files || [])]);
              e.target.value = "";
            }}
          />
          <button className="primary" onClick={() => file.current?.click()}>
            <Plus />
            导入媒体
          </button>
        </div>
      </header>
      {guide && (
        <Dialog
          title="工作台使用指南"
          close={() => showGuide(false)}
          variant="studioHelp"
        >
          <img className="dialogArt" src="/art/studio.webp" alt="" />
          <div className="dialogContent">
            <h2>从一段视频开始</h2>
            <ol>
              <li>
                <b>导入本机素材</b>
                <p>
                  选择 MP4、MP3 或
                  M4A，在「任务中心」看处理进度。上传暂停后可重新选择原文件续传。
                </p>
              </li>
              <li>
                <b>找到想回看的片段</b>
                <p>
                  在媒体库搜一句话，选择语音字幕或画面文字。点搜索结果跳转，在播放器下方记下时间点笔记。
                </p>
              </li>
              <li>
                <b>需要分享时再制作学习包</b>
                <p>
                  点击「制作学习包」把片段带进学习平台。登录后可校对、保存私密草稿，再自行选择是否发布。
                </p>
              </li>
            </ol>
            <p>
              媒体库由这台电脑上的本地服务管理，切换学习账号不会切换媒体库。
            </p>
            <button
              className="primary"
              onClick={() => {
                showGuide(false);
                file.current?.click();
              }}
            >
              选择本地文件
            </button>
            <a href="/#pack-new" target="_blank" rel="noopener">
              用现有文字制作学习包 ↗
            </a>
          </div>
        </Dialog>
      )}
      <main tabIndex={-1} className={"wrap " + view}>
        {view === "library" && (
          <div className="heading studioIntro">
            <p>CLIPMIND　 /　 本地工作台</p>
            <h1>整理你的音视频</h1>
            <p>在本机搜索字幕和画面，回到原片核对，留下时间点笔记。</p>
            <button className="studioHow" onClick={() => showGuide(true)}>
              查看使用指南 <ArrowRight />
            </button>
          </div>
        )}
        {view !== "tasks" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <Search />
            <input
              aria-label="搜索"
              value={q}
              onChange={(e) => {
                seq.current++;
                tell("");
                setQ(e.target.value);
              }}
              maxLength={300}
              placeholder="搜索讲解、画面文字或课程关键词…"
              required
            />
            {q && (
              <button
                type="button"
                aria-label="清空"
                onClick={() => go("library")}
              >
                <X />
              </button>
            )}
            <select
              aria-label="来源"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                if (q.trim()) search(q, e.target.value);
              }}
            >
              <option value="ask">按问题找证据</option>
              <option value="all">全部来源</option>
              <option value="speech">语音字幕</option>
              <option value="screen">画面文字</option>
            </select>
            <button className="primary">
              {source === "ask" ? "找证据" : "搜索"} <ArrowRight />
            </button>
          </form>
        )}
        {msg && <p role="status">{msg}</p>}
        {view === "library" && (
          <>
            <LocalResume media={items} play={open} />
            <div className="head">
              <h2>
                我的媒体 <small>{items.length}</small>
              </h2>
              <div className="seg">
                {["全部", "视频", "音频"].map((t) => (
                  <button
                    key={t}
                    onClick={() => setType(t)}
                    className={type === t ? "on" : ""}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {transfers.count > 0 && (
              <button className="notice" onClick={() => go("tasks")}>
                查看 {transfers.count} 份待传文件，继续导入 <ChevronRight />
              </button>
            )}
            {jobs > 0 && (
              <button className="notice" onClick={() => go("tasks")}>
                有 {jobs} 份媒体正在处理或需要关注 <ChevronRight />
              </button>
            )}
            <div className="grid">
              {items
                .filter(
                  (m) =>
                    type === "全部" ||
                    (m.frames.length ? "视频" : "音频") === type,
                )
                .map((m) => {
                  const sec =
                    m.codeAt ??
                    (m.source.startsWith("ClipMind")
                      ? 0
                      : m.frames.find(
                          (n) => n >= Math.min(395, m.duration * 0.35),
                        ) || 0);
                  return (
                    <article key={m.id}>
                      <button
                        className="card"
                        onClick={() => {
                          setHits([]);
                          open(m.id);
                        }}
                      >
                        <div className="cover">
                          {m.frames.length ? (
                            <img src={url(m.id) + "/frames/" + sec} />
                          ) : (
                            <Wave />
                          )}
                          <span className="play">
                            <Play fill="currentColor" />
                          </span>
                          <time>{time(m.duration)}</time>
                        </div>
                        <div className="pad">
                          <h3>{title(m)}</h3>
                          <div className="meta">
                            {m.frames.length ? (
                              <GalleryVerticalEnd />
                            ) : (
                              <AudioLines />
                            )}
                            {m.count} 条字幕{" "}
                            {m.screens > 0 ? " · " + m.screens + " 帧识别" : ""}
                          </div>
                        </div>
                      </button>
                      {m.codeAt != null && (
                        <button
                          className="replay"
                          onClick={() => open(m.id, m.codeAt, "代码")}
                        >
                          <Code2 />
                          代码回放 <ChevronRight />
                        </button>
                      )}
                    </article>
                  );
                })}
            </div>
            {!items.some(
              (m) =>
                type === "全部" || (m.frames.length ? "视频" : "音频") === type,
            ) && (
              <div className="studioEmpty">
                {jobs ? (
                  <>
                    <h3>查看处理进度</h3>
                    <button onClick={() => go("tasks")}>
                      前往任务中心 <ArrowRight />
                    </button>
                  </>
                ) : items.length ? (
                  <>
                    <h3>没有符合条件的媒体</h3>
                    <button onClick={() => setType("全部")}>
                      显示全部媒体
                    </button>
                  </>
                ) : (
                  <>
                    <UploadCloud />
                    <h3>把第一份素材拖到这里</h3>
                    <p>支持 MP4、MP3 和 M4A。也可以从电脑选择文件。</p>
                    <button
                      className="primary"
                      onClick={() => file.current?.click()}
                    >
                      选择文件
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        )}
        {view === "tasks" && (
          <>
            <div className="studioIntro transferIntro">
              <p>本地工作台　/　任务中心</p>
              <h1>上传与分析任务</h1>
              <p>
                拖入 MP4、MP3 或 M4A，每个文件最多 2 GB。
                <br />
                已传分片在本机保留 24 小时，重新选择原文件即可续传。
              </p>
              <button onClick={() => file.current?.click()}>
                <UploadCloud />
                选择音视频
              </button>
            </div>
            {transfers.panel}
            <div className="head">
              <h2>分析进度</h2>
              <span>
                {task?.driver === "streams" ? "Redis Streams" : "本地队列"} ·{" "}
                {task?.online ? "已连接" : "连接中"}
              </span>
            </div>
            <div className="stats">
              {[
                ["已完成", media.length - jobs],
                ["未完成", jobs],
                ["语音字幕", items.reduce((a, m) => a + (m.count || 0), 0)],
                ["已分析画面", items.reduce((a, m) => a + (m.screens || 0), 0)],
              ].map(([n, v]) => (
                <div key={n}>
                  {n}
                  <b>{v}</b>
                </div>
              ))}
            </div>
            {media.map((m) => {
              const job = task?.jobs.find((j) => j.id === m.id);
              return (
                <section key={m.id} className="task">
                  <div className="head">
                    <h3>{title(m)}</h3>
                    <b>
                      {phases[m.status]} · {m.progress}%
                    </b>
                  </div>
                  <progress max={100} value={m.progress} />
                  <div className="meta">
                    {job && "第 " + job.attempt + " 次执行　"}
                    {m.timing &&
                      Object.entries({ ...m.timing, ocr: m.ocrSeconds }).map(
                        ([k, v]) =>
                          v != null && (
                            <span key={k}>
                              {
                                (
                                  {
                                    audio: "音轨",
                                    asr: "转写",
                                    embedding: "索引",
                                    frames: "抽帧",
                                    ocr: "画面识别",
                                  } as Record<string, string>
                                )[k]
                              }{" "}
                              {v.toFixed(1)}s　
                            </span>
                          ),
                      )}
                    {ready(m) && (
                      <button onClick={() => open(m.id)}>
                        查看内容 <ChevronRight />
                      </button>
                    )}
                    {m.status === "FAILED" && (
                      <button
                        onClick={() =>
                          api("media/" + m.id + "/retry", {
                            method: "POST",
                            headers: { "X-ClipMind": "local" },
                          })
                            .then(refresh)
                            .catch((e) => tell(e.message))
                        }
                      >
                        重新处理
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </>
        )}
        {view === "studio" && active && (
          <>
            <div className="head">
              <button onClick={() => go("library")}>
                <ArrowLeft />
                媒体库
              </button>
              {active.frames.length > 0 && active.status === "READY" && (
                <Manual
                  key={id}
                  media={active}
                  frames={frames}
                  subs={subs}
                  pause={() => {
                    setPlaying(-1);
                    video.current?.pause();
                  }}
                  jump={(t) => {
                    setTab("字幕");
                    seek(t, true);
                  }}
                />
              )}
              <Tutor
                key={"notes" + id}
                scope={id}
                onOpen={() => {
                  setPlaying(-1);
                  video.current?.pause();
                }}
                parts={chapters.map((h) => ({
                  name: time(h.start) + " – " + time(h.end),
                  link: "/?media=" + id + "&t=" + h.start,
                  text: [h.text, h.ocr].filter(Boolean).join("\n"),
                }))}
              />
              <button
                className="studioPack"
                disabled={sending || !chapters.length}
                onClick={() => {
                  video.current?.pause();
                  prepareMaterial(
                    chapters.map((h, i) => ({
                      name: "片段 " + (i + 1),
                      second: Math.floor(h.start),
                      text: [h.text, h.ocr]
                        .filter(Boolean)
                        .join("\n")
                        .slice(0, 2200),
                      frame:
                        h.at === undefined
                          ? undefined
                          : url(id) + "/frames/" + h.at,
                    })),
                  );
                }}
              >
                {sending ? "正在打开编辑器…" : "制作学习包"}
              </button>
              <button onClick={download} disabled={!subs.length}>
                <Download />
                导出字幕
              </button>
            </div>
            {chapters.length > 0 && (
              <p className="studioHint">
                可选 {chapters.length} 个片段 ·{" "}
                {chapters.filter((h) => h.at !== undefined).length} 个含画面。
                制作学习包时可逐段校对，画面仅供本地视觉模型使用。
              </p>
            )}
            <div className="desk">
              <div>
                <div className="player">
                  {!active.frames.length && <Wave />}
                  <video
                    controls
                    playsInline
                    key={id}
                    ref={(v) => {
                      video.current = v;
                    }}
                    src={url(id) + "/stream"}
                    onLoadedMetadata={(e) => {
                      e.currentTarget.currentTime = seekTo.current;
                      if (autoplay.current)
                        e.currentTarget.play().catch(() => {});
                    }}
                    onEnded={(e) => {
                      remember(id, e.currentTarget);
                      advance(e.currentTarget);
                    }}
                    onTimeUpdate={(e) => {
                      remember(id, e.currentTarget);
                      setNow(e.currentTarget.currentTime);
                      advance(e.currentTarget);
                    }}
                  />
                </div>
                <h2>{title(active)}</h2>
                <div className="meta">
                  <Clock3 />
                  {time(active.duration)}　{active.source}　{active.count}{" "}
                  条字幕
                </div>
                <TimeNotes
                  key={id}
                  id={id}
                  now={now}
                  seek={seek}
                  capture={() => {
                    setPlaying(-1);
                    video.current?.pause();
                    return video.current?.currentTime ?? now;
                  }}
                />
                {frames.length > 0 && (
                  <>
                    <div className="head">
                      <h3>画面时间轴</h3>
                      <small>{frames.length} 帧</small>
                    </div>
                    <div className="strip">
                      {frames.map((f, i) => (
                        <button
                          key={f.at}
                          className={i === shot ? "current" : ""}
                          onClick={() => seek(f.at)}
                        >
                          <img
                            loading="lazy"
                            src={url(id) + "/frames/" + f.at}
                          />
                          <time>{time(f.at)}</time>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <section className="panel">
                <div className="seg">
                  {[
                    ...(hits.length
                      ? [hits[0].source === "excerpt" ? "证据" : "结果"]
                      : []),
                    "笔记",
                    "摘录" + (clips.length ? " " + clips.length : ""),
                    "字幕",
                    ...(frames.length ? ["画面"] : []),
                    ...(rev.length > 1 ? ["代码"] : []),
                  ].map((t) => (
                    <button
                      key={t}
                      className={
                        tab === t || (t.startsWith("摘录") && tab === "摘录")
                          ? "on"
                          : ""
                      }
                      onClick={() => setTab(t.startsWith("摘录") ? "摘录" : t)}
                    >
                      {t === "代码" ? "代码回放" : t}
                    </button>
                  ))}
                </div>
                <div className="scroll" key={tab}>
                  {["笔记", "摘录", "证据"].includes(tab) &&
                    (() => {
                      const list =
                        tab === "笔记"
                          ? chapters
                          : tab === "摘录"
                            ? clips
                            : hits;
                      const prompt = tab === "证据" ? question : "";
                      return (
                        <>
                          <div className="tools">
                            <strong>
                              {tab === "证据"
                                ? "原片摘录 · " + question
                                : tab === "笔记"
                                  ? "分段笔记 · 自动摘句"
                                  : "本次摘录 · 刷新后清空"}
                            </strong>
                            {list.length ? (
                              <>
                                <div>
                                  {tab === "摘录" && (
                                    <button
                                      onClick={() => {
                                        if (playing < 0) playClip(0);
                                        else {
                                          video.current?.pause();
                                          setPlaying(-1);
                                        }
                                      }}
                                    >
                                      <Play />
                                      {playing < 0 ? "连续回放" : "停止连播"}
                                    </button>
                                  )}
                                  <button
                                    onClick={() => pack(list, true, prompt)}
                                  >
                                    复制给 AI
                                  </button>
                                  <button
                                    onClick={() => pack(list, false, prompt)}
                                  >
                                    <Download />
                                    Markdown
                                  </button>
                                </div>
                                <small>
                                  复制包含文字和本机链接，请先核对隐私。不会自动上传。
                                </small>
                              </>
                            ) : (
                              <p>
                                {tab === "摘录"
                                  ? "在结果或笔记中加入片段，可跨视频回放。"
                                  : "暂时没有可用的字幕。"}
                              </p>
                            )}
                          </div>
                          {list.map((h, i) => (
                            <div className="extract" key={i}>
                              <button
                                className={
                                  "row " +
                                  (h.id === id && now >= h.start && now < h.end
                                    ? "current"
                                    : "")
                                }
                                onClick={() => open(h.id, h.start, tab, true)}
                              >
                                <b>
                                  {time(h.start)} – {time(h.end)}
                                </b>
                                <small>
                                  {media.find((m) => m.id === h.id)?.title}
                                </small>
                                {h.at != null && (
                                  <img
                                    loading="lazy"
                                    src={url(h.id) + "/frames/" + h.at}
                                  />
                                )}
                                {h.text}
                              </button>
                              {h.ocr && (
                                <details>
                                  <summary>查看画面文字</summary>
                                  <pre>{h.ocr}</pre>
                                </details>
                              )}
                              {save(h)}
                            </div>
                          ))}
                        </>
                      );
                    })()}
                  {tab === "结果" &&
                    hits.map((h, i) => (
                      <div className="extract" key={i}>
                        <button
                          className={
                            "row " +
                            (h.id === id && Math.abs(h.start - now) < 0.8
                              ? "current"
                              : "")
                          }
                          key={i}
                          onClick={() => open(h.id, h.start, "结果", true)}
                        >
                          <b>
                            {time(h.start)}　
                            {h.source === "screen" ? "画面文字" : "语音字幕"}
                          </b>
                          <small>
                            {title(media.find((m) => m.id === h.id)!)}
                          </small>
                          {h.source === "screen" && (
                            <img src={url(h.id) + "/frames/" + h.start} />
                          )}{" "}
                          {h.text}
                        </button>
                        {save(h)}
                      </div>
                    ))}
                  {tab === "字幕" &&
                    subs.map((s, i) => (
                      <button
                        className={"row " + (line === i ? "current" : "")}
                        key={i}
                        onClick={() => seek(s.start, true)}
                      >
                        <b>{time(s.start)}</b>
                        {s.text}
                      </button>
                    ))}
                  {tab === "画面" &&
                    frames.map((f, i) => (
                      <button
                        className={"row " + (shot === i ? "current" : "")}
                        key={f.at}
                        onClick={() => seek(f.at)}
                      >
                        <b>{time(f.at)}　画面原文 · OCR</b>
                        <img loading="lazy" src={url(id) + "/frames/" + f.at} />
                        {f.lines.map((l) => l.text).join("  ") ||
                          "未识别到文字"}
                      </button>
                    ))}
                  {tab === "代码" && cur && (
                    <div className="code">
                      <h3>
                        <Code2 />
                        {cur.file}
                      </h3>
                      <p>按画面识别的可见代码对照，符号和滚动可能导致误差。</p>
                      <div className="versions">
                        {rev.map((r, i) => (
                          <button
                            className={vi === i ? "on" : ""}
                            key={r.at}
                            onClick={() => seek(r.at)}
                          >
                            {time(r.at)}
                          </button>
                        ))}
                      </div>
                      <div className="compare">
                        {[prev, cur].map(
                          (f) =>
                            f && (
                              <button key={f.at} onClick={() => seek(f.at)}>
                                <img src={url(id) + "/frames/" + f.at} />
                                <time>{time(f.at)}</time>
                              </button>
                            ),
                        )}
                      </div>
                      <p>
                        {prev?.file === cur.file
                          ? time(prev.at) + " → " + time(cur.at)
                          : "当前文件首次识别"}
                      </p>
                      <pre>
                        {diff(
                          prev?.file === cur.file ? prev.code : [],
                          cur.code,
                        ).map((d, i) => (
                          <div
                            key={i}
                            className={
                              d.kind === "+"
                                ? "plus"
                                : d.kind === "-"
                                  ? "minus"
                                  : ""
                            }
                          >
                            {d.kind} {d.text}
                          </div>
                        ))}
                      </pre>
                      <button
                        onClick={() =>
                          navigator.clipboard
                            .writeText(cur.code.join("\n"))
                            .then(() => tell("已复制识别代码"))
                            .catch(() => tell("请手动选取代码复制"))
                        }
                      >
                        <Check />
                        复制可见代码
                      </button>
                      <p>对应讲解</p>
                      {subs
                        .filter(
                          (s) =>
                            s.start >= cur.at - 2 &&
                            s.start < (rev[vi + 1]?.at ?? cur.at + 15) - 2,
                        )
                        .map((s) => (
                          <button
                            className="row"
                            key={s.start}
                            onClick={() => seek(s.start, true)}
                          >
                            <b>{time(s.start)}</b>
                            {s.text}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
        <footer>
          ClipMind　 /　 本地识别与检索　 ·　 自动转写和画面文字请以原片为准
        </footer>
      </main>
    </div>
  );
}
