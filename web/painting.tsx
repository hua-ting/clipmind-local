import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { paintScene, type Painting } from "./brush";
import "./painting.css";

export const Motion = createContext(true);
const reduce = "(prefers-reduced-motion: reduce)";
export function useMotion() {
  const [quiet, setQuiet] = useState(() => matchMedia(reduce).matches);
  const [paused, pause] = useState(false);
  useEffect(() => {
    const preference = matchMedia(reduce);
    const update = () => setQuiet(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  const label = paused ? "开启画面动效" : "暂停画面动效";
  const control = !quiet && (
    <button
      aria-label={label}
      title={label}
      className="motionControl"
      onClick={() => pause(!paused)}
    >
      {paused ? <Play /> : <Pause />}
    </button>
  );
  return { playing: !quiet && !paused, control };
}

const invitations = {
  summer: "放飞蝴蝶",
  sea: "唤来鱼群",
  sunset: "惊起归鸟",
  night: "放一盏灯",
};
export function LivingArt({
  scene,
  underlay,
  variant,
}: {
  scene: Painting;
  underlay?: Painting;
  variant: "canvas" | "chapterArt" | "noteArt";
}) {
  const playing = useContext(Motion);
  const hero = variant === "canvas";
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof paintScene>>(undefined);
  const hint = useRef<HTMLSpanElement>(null);
  const [touched, interact] = useState(false);
  useEffect(() => {
    interact(false);
    if (!playing || !canvas.current) return;
    const paint = paintScene(canvas.current, scene.id);
    engine.current = paint;
    return () => {
      paint?.dispose();
      engine.current = undefined;
    };
  }, [scene, playing]);
  return (
    <div
      className={"livingArt " + variant}
      data-scene={scene.id}
      style={hero ? { backgroundImage: "url(" + scene.thumb + ")" } : undefined}
    >
      {playing && underlay && (
        <img
          key={underlay.id}
          className="previousArt"
          src={underlay.image}
          alt=""
        />
      )}
      <img
        className="currentArt"
        key={scene.id}
        src={scene.image}
        loading={hero ? "eager" : "lazy"}
        fetchPriority={hero ? "high" : "auto"}
        alt={hero ? scene.alt : ""}
      />
      {playing && (
        <>
          <canvas ref={canvas} aria-hidden="true" />
          <button
            type="button"
            className="artPlay"
            aria-label={invitations[scene.id]}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse" || scene.id !== "summer") return;
              const r = canvas.current!.getBoundingClientRect();
              engine.current?.follow({
                x: (e.clientX - r.left) / r.width,
                y: (e.clientY - r.top) / r.height,
              });
            }}
            onPointerLeave={() => engine.current?.follow()}
            onClick={(e) => {
              const rect = canvas.current!.getBoundingClientRect();
              const spot = hint.current!.getBoundingClientRect();
              const x = e.detail ? e.clientX : spot.left + spot.width / 2;
              const y = e.detail ? e.clientY : spot.top + spot.height / 2;
              engine.current?.wake(
                (x - rect.left) / rect.width,
                (y - rect.top) / rect.height,
              );
              interact(true);
            }}
          >
            <span
              ref={hint}
              className={"artHint" + (touched ? " quietHint" : "")}
            >
              <i />
              <span>{invitations[scene.id]}</span>
            </span>
          </button>
        </>
      )}
    </div>
  );
}

const chapters = ["序章", "学习路线", "课程问答", "社区学习包", "开始学习"];
export function ReadingRibbon() {
  const playing = useContext(Motion);
  const rail = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [show, reveal] = useState(false);
  useEffect(() => {
    const root = rail.current!;
    const pages = [
      ...root.parentElement!.querySelectorAll<HTMLElement>(
        ".welcome,.tour>section",
      ),
    ];
    let frame = 0;
    function update() {
      frame = 0;
      const height = window.innerHeight;
      const first = pages[0].getBoundingClientRect();
      const last = pages.at(-1)!.getBoundingClientRect();
      let selected = 0;
      pages.forEach((el, i) => {
        if (el.getBoundingClientRect().top < height * 0.46) selected = i;
      });
      const depth = Math.min(
        1,
        Math.max(0, -first.top / Math.max(last.bottom - first.top - height, 1)),
      );
      if (window.innerWidth <= 1000)
        root.style.setProperty("--depth", String(depth));
      setActive(last.bottom <= height + 1 ? pages.length - 1 : selected);
      reveal(first.bottom < height * 0.65);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    // Give browsers without scroll timelines an entrance when a chapter comes into view.
    const entrances = CSS.supports("animation-timeline: view()")
      ? null
      : new IntersectionObserver((entries) => {
          for (const entry of entries)
            entry.target.classList.toggle("pageVisible", entry.isIntersecting);
        });
    root
      .parentElement!.querySelectorAll(".tour>section")
      .forEach((page) => entrances?.observe(page));
    const size = new ResizeObserver(schedule);
    pages.forEach((page) => size.observe(page));
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      size.disconnect();
      entrances?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return (
    <nav
      className="chapterRibbon"
      aria-label="官网章节"
      ref={rail}
      data-visible={show}
    >
      {chapters.map((label, i) => (
        <button
          key={label}
          aria-current={active === i ? "location" : undefined}
          onClick={() => {
            const target =
              rail.current!.parentElement!.querySelectorAll<HTMLElement>(
                ".welcome,.tour>section",
              )[i];
            target?.scrollIntoView({
              behavior: playing ? "smooth" : "instant",
            });
          }}
        >
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
