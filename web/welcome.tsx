import { useState, useEffect, useContext, lazy } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  MessagesSquare,
  Layers,
  Route,
  Mail,
  Check,
  ChevronDown,
} from "lucide-react";
import { Chapter } from "./ui";
import { SiteHeader, Dialog, scenes } from "./edition";
import { Motion, LivingArt, ReadingRibbon, useMotion } from "./painting";
const SampleLesson = lazy(() =>
  import("./tour").then((m) => ({ default: m.SampleLesson })),
);
const Tour = lazy(() => import("./tour").then((m) => ({ default: m.Tour })));
import { useGallery } from "./gallery";
import "./welcome.css";
import "./tour.css";

function PreviewLogin({ close }: { close: () => void }) {
  const [register, changeMode] = useState(false);
  const [done, finish] = useState(false);
  return (
    <Dialog title="登录或注册" close={close}>
      <div className="dialogArt">
        <span>ClipMind</span>
      </div>
      <div className="dialogContent">
        {done ? (
          <div role="status">
            <h2>演示结束</h2>
            <p>没有发送邮件或更改账号。你可以直接进入课程库，免费学习短课。</p>
            <a className="primary" href="#discover">
              去选课
              <ArrowRight />
            </a>
            <button className="modeLink" onClick={() => finish(false)}>
              返回{register ? "注册" : "登录"}
            </button>
          </div>
        ) : (
          <>
            <h2>{register ? "创建账号" : "欢迎回来"}</h2>
            <p>仅供界面体验，可使用示例邮箱。不会发送或保存输入内容。</p>
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                finish(true);
              }}
            >
              <label>
                邮箱地址
                <span>
                  <Mail />
                  <input
                    required
                    type="email"
                    defaultValue="reader@example.com"
                    placeholder="输入邮箱地址"
                    autoComplete="off"
                  />
                </span>
              </label>
              <button className="primary">
                {register ? "注册" : "登录"}体验
                <ArrowRight />
              </button>
            </form>
            <button className="modeLink" onClick={() => changeMode(!register)}>
              {register ? "已有账号？去登录" : "还没有账号？去注册"}
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

function ScrollCue({ ready }: { ready: boolean }) {
  const playing = useContext(Motion);
  return (
    <button
      type="button"
      className="scrollCue"
      disabled={!ready}
      onClick={() =>
        document.getElementById("tour")?.scrollIntoView({
          behavior: !playing ? "instant" : "smooth",
        })
      }
    >
      向下探索
      <ChevronDown />
    </button>
  );
}
const chapters = {
  summer: {
    opening: "保持好奇，",
    lead: "世界就是",
    accent: "课堂",
    end: "。",
    lines: [
      "从一门免费短课开始，沿着喜欢的路线学下去。",
      "与社区分享笔记，让 AI 帮你解开疑问。",
    ],
    icon: BookOpen,
    action: "试读一节",
    target: null,
  },
  sea: {
    opening: "一个问题，",
    lead: "带你游",
    accent: "多远",
    end: "？",
    lines: [
      "读到不懂的地方，直接向课程提问。",
      "跟着答案里的出处，回到讲解的那一节。",
    ],
    icon: MessagesSquare,
    action: "看问答示例",
    target: ".deepDive .questionSample",
  },
  sunset: {
    opening: "分享一页，",
    lead: "点亮",
    accent: "一扇窗",
    end: "。",
    lines: [
      "把你的笔记、卡片和练习整理成学习包。",
      "你记下的好方法，别人也能免费学。",
    ],
    icon: Layers,
    action: "翻一张卡片",
    target: ".sharedNotes .memorySample",
  },
  night: {
    opening: "今天学一点，",
    lead: "明天",
    accent: "接着学",
    end: "。",
    lines: [
      "选一条喜欢的学习路线，每次学一小节。",
      "登录后，换台设备也能从上次的进度继续。",
    ],
    icon: Route,
    action: "选一条路线",
    target: ".tourRoute .routePicker",
  },
};
export function Welcome() {
  useEffect(() => {
    document.title = "ClipMind · 保持好奇，世界就是课堂";
  }, []);
  const { index, underlay, requested, unavailable, select, step, gestures } =
    useGallery();
  const [showTour, loadTour] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // Let the hero arrive before fetching the below-the-fold course catalog.
    const art = document.querySelector<HTMLImageElement>(".canvas .currentArt");
    const start = () => loadTour(true);
    if (!art || art.complete) {
      start();
      return;
    }
    const timer = window.setTimeout(start, 1200);
    art.addEventListener("load", start);
    art.addEventListener("error", start);
    return () => {
      clearTimeout(timer);
      art.removeEventListener("load", start);
      art.removeEventListener("error", start);
    };
  }, []);
  const [modal, open] = useState<"login" | "sample">();
  const { playing, control } = useMotion();
  const scene = scenes[index];
  const close = () => open(undefined);
  const chapter = chapters[scene.id];
  function preview() {
    if (!chapter.target) {
      open("sample");
      return;
    }
    const sample = document.querySelector<HTMLElement>(chapter.target);
    if (!sample) return;
    const selected =
      sample.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
      sample;
    selected.focus({ preventScroll: true });
    // Anchor on the static section. The example itself moves as the page scrolls.
    const section = sample.closest("section")!;
    const block =
      section.id === "tour"
        ? "start"
        : section.offsetHeight > innerHeight + 1
          ? "end"
          : "center";
    const short = innerHeight < 510;
    const anchor = short ? sample : section;
    anchor.scrollIntoView({
      behavior: playing ? "smooth" : "instant",
      block: short ? "center" : block,
    });
  }
  return (
    <Motion.Provider value={playing}>
      <main className="frontPage" data-still={!playing}>
        <div className="welcome" data-scene={scene.id} {...gestures}>
          <LivingArt scene={scene} underlay={underlay} variant="canvas" />
          <SiteHeader
            page="welcome"
            motion={control}
            login={() => open("login")}
          />
          <div className="invitation">
            <div key={scene.id} className="chapterCopy">
              <h1>
                {chapter.opening}
                <br />
                {chapter.lead}
                <span>
                  {chapter.accent}
                  <svg
                    viewBox="0 0 196 19"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M0 14Q65 -1 149 4l-12-2q23 0 56 8l-22-2 17 5C113 6 77 6 6 17l12-4Z" />
                    <path d="M22 17Q95 3 167 12q-63-4-145 5M36 8Q92-1 148 2q-52-1-112 6" />
                  </svg>
                </span>
                {chapter.end}
              </h1>
              <p>
                {chapter.lines[0]}
                <br />
                {chapter.lines[1]}
              </p>
            </div>
            <div className="welcomeActions">
              <a href="#discover">
                免费开始学习
                <ArrowRight />
              </a>
              <button onClick={preview} disabled={!!chapter.target && !ready}>
                <chapter.icon />
                {chapter.action}
              </button>
            </div>
          </div>
          <div
            className="gallery"
            role="group"
            aria-label="切换首页画作"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                step(e.key === "ArrowLeft" ? -1 : 1);
              }
            }}
          >
            <div className="galleryPager">
              <button aria-label="上一幅" onClick={() => step(-1)}>
                <ArrowLeft />
              </button>
              <button aria-label="下一幅" onClick={() => step(1)}>
                <ArrowRight />
              </button>
              <div className="sceneIndex" aria-hidden="true">
                0{index + 1}
                <span>
                  <i
                    style={{
                      transform: "scaleX(" + (index + 1) / scenes.length + ")",
                    }}
                  />
                </span>
                0{scenes.length}
              </div>
            </div>
            <ScrollCue ready={ready} />
            <div className="galleryArt">
              <span
                aria-live="polite"
                aria-atomic="true"
                data-error={unavailable}
              >
                {unavailable ? "加载失败，请重试" : scene.title}
              </span>
              {scenes.map((s, i) => (
                <button
                  key={s.id}
                  aria-label={s.title}
                  aria-pressed={index === i}
                  aria-busy={requested === i && index !== i}
                  onClick={() => select(i)}
                >
                  <img src={s.thumb} width="92" height="58" alt="" />
                  {index === i && <Check />}
                </button>
              ))}
            </div>
          </div>
          {modal === "login" && <PreviewLogin close={close} />}
          {modal === "sample" && (
            <Chapter>
              <SampleLesson close={close} />
            </Chapter>
          )}
        </div>
        {showTour && (
          <Chapter>
            <Tour scene={scene.id} ready={setReady} />
            <ReadingRibbon />
          </Chapter>
        )}
      </main>
    </Motion.Provider>
  );
}
