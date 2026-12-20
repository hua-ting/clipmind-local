import { useEffect, useRef, useState, type ReactNode } from "react";
import { studioUrl, studioEnabled } from "./studio-link";
import { ReadingLight } from "./light";
import { ArrowUpRight, CircleHelp, Menu, UserRound, X } from "lucide-react";

export const scenes = [
  {
    id: "summer",
    title: "夏日翻页",
    image: "/art/summer.webp",
    thumb: "/art/summer-small.webp",
    alt: "夏日的风吹开窗边的书，蝴蝶停在阳光里",
  },
  {
    id: "sea",
    title: "深海漫游",
    image: "/art/sea.webp",
    thumb: "/art/sea-small.webp",
    alt: "蓝鲸游向海面的纸船",
  },
  {
    id: "sunset",
    title: "落日来信",
    image: "/art/sunset.webp",
    thumb: "/art/sunset-small.webp",
    alt: "小猫望着纸飞机飞向落日",
  },
  {
    id: "night",
    title: "灯火归航",
    image: "/art/night.webp",
    thumb: "/art/night-small.webp",
    alt: "暮色里，岸边的灯火映在海面上",
  },
] as const;

export function Wordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 48 40" fill="currentColor" aria-hidden="true">
        <path d="M1 13 46 2 19 18Z" />
        <path d="M16 20 46 2 27 32Z" />
        <path d="m15 23 7 7-8 6Z" opacity=".7" />
      </svg>
      ClipMind
    </span>
  );
}

export function Dialog({
  title,
  close,
  children,
  variant = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  variant?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className={"editionDialog " + variant}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialogSheet">
        <button
          type="button"
          className="dismiss"
          aria-label="关闭"
          onClick={close}
        >
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}

const pages = [
  ["discover", "发现课程", ["course", "recommendations", "starter", "guide"]],
  ["routes", "学习路线", ["custom-route", "route-plaza", "my-routes"]],
  [
    "packs",
    "学习包",
    ["pack", "pack-template", "pack-new", "pack-copy", "pack-edit"],
  ],
  ["ask", "课程问答", []],
] as const;
const offlinePages = [
  ...pages.slice(0, 2),
  ["review", "知识卡片", []],
  ["mine", "我的学习", []],
  ["saved", "我的收藏", []],
] as const;

export function SiteHeader({
  page,
  standalone = false,
  home,
  login,
  motion,
  account,
  children,
}: {
  page: string;
  standalone?: boolean;
  home?: (route: string) => void;
  login?: () => void;
  motion?: ReactNode;
  account?: ReactNode;
  children?: ReactNode;
}) {
  const [menu, showMenu] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const closeMenu = () => showMenu(false);
  useEffect(() => {
    const el = bar.current!;
    function dismiss(event?: Event) {
      for (const pop of el.querySelectorAll(
        ".siteTools > .progressAccount[open]",
      )) {
        if (
          !event ||
          event.type === "keydown" ||
          !pop.contains(event.target as Node)
        ) {
          pop.removeAttribute("open");
          if (event?.type === "keydown") pop.querySelector("summary")?.focus();
        }
      }
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") dismiss(e);
    }
    function reset() {
      dismiss();
      closeMenu();
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    window.addEventListener("hashchange", reset);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("hashchange", reset);
    };
  }, []);
  const links = (
    <>
      {login && (
        <a href="#welcome" aria-current="page">
          首页
        </a>
      )}
      {(standalone || login) &&
        (standalone ? offlinePages : pages).map(([route, title, related]) => (
          <a
            key={route}
            href={"#" + route}
            aria-current={
              route === page || (related as readonly string[]).includes(page)
                ? "page"
                : undefined
            }
            onClick={(e) => {
              if (
                home &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.shiftKey &&
                !e.altKey
              ) {
                e.preventDefault();
                home(route);
              }
            }}
          >
            {title}
          </a>
        ))}
      {children}
    </>
  );
  const studio = studioEnabled && !login && (
    <a
      className="studioLink"
      href={studioUrl}
      target="_blank"
      rel="noopener"
      title="在新标签页打开本地工作台，保留当前学习位置"
    >
      本地工作台
      <ArrowUpRight />
    </a>
  );
  return (
    <header className="siteHeader" ref={bar}>
      <div className="siteRow">
        <a
          href={standalone ? "#discover" : "#welcome"}
          className="homeLink"
          aria-label={standalone ? "ClipMind 发现课程" : "ClipMind 首页"}
        >
          <Wordmark />
        </a>
        <nav className="desktopLinks" aria-label="主导航">
          {!menu && links}
        </nav>
        <div className="siteTools">
          {studio}
          {!login && (
            <a
              className="helpLink"
              href="#guide"
              aria-label="使用指南"
              title="使用指南"
            >
              <CircleHelp />
            </a>
          )}
          {motion}
          {!login && <ReadingLight />}
          {account}
          {login && (
            <button className="openLogin" onClick={login}>
              <UserRound />
              登录 / 注册
            </button>
          )}
          <button
            className="openMenu"
            aria-label="打开导航"
            aria-haspopup="dialog"
            onClick={() => showMenu(true)}
          >
            <Menu />
          </button>
        </div>
      </div>
      {menu && (
        <Dialog title="网站导航" close={closeMenu} variant="mobileMenu">
          <Wordmark />
          <nav
            aria-label="移动导航"
            onClick={(e) => {
              if ((e.target as Element).closest("a")) closeMenu();
            }}
          >
            {links}
            <a href="#guide">使用指南</a>
            {studio}
          </nav>
        </Dialog>
      )}
    </header>
  );
}
