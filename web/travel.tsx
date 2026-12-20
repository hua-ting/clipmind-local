import { useEffect, useState } from "react";
import { Download, RefreshCw, Check, WifiOff } from "lucide-react";
import { Action, Sheet } from "./ui";
import { standalone } from "./studio-link";
import "./travel.css";

const worker =
  !standalone &&
  window.isSecureContext &&
  "caches" in window &&
  "serviceWorker" in navigator
    ? navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .catch(() => null)
    : null;

const name = "clipmind-lessons-v1";
const path = "/offline.html";
export function TravelKit() {
  const [saved, save] = useState<boolean>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (worker)
      caches
        .match(path, { cacheName: name })
        .then((entry) => save(!!entry))
        .catch(() => say("无法读取缓存，请检查浏览器的存储权限。"));
  }, []);
  async function update(remove = false) {
    wait(true);
    fail(false);
    say("");
    try {
      if (remove) {
        await caches.delete(name);
        save(false);
        say("已移除离线短课，学习记录仍然保留。");
      } else {
        if (!(await worker)) throw Error();
        const result = await fetch(path, {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
        });
        if (
          !result.ok ||
          !result.headers.get("Content-Type")?.includes("text/html")
        )
          throw Error();
        const html = await result.text();
        if (
          !html.includes('data-offline="true"') ||
          !html.trimEnd().endsWith("</html>")
        )
          throw Error();
        const cache = await caches.open(name);
        await cache.put(
          path,
          new Response(html, {
            headers: { "Content-Type": "text/html;charset=utf-8" },
          }),
        );
        save(true);
        say("已保存。断网后重新打开本站，就能继续学习。");
      }
    } catch {
      fail(true);
      say(
        remove
          ? "移除失败，请检查浏览器的存储权限。"
          : "未能保存，请检查网络和剩余空间，再试一次。",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <Sheet className="travelKit" aria-labelledby="travelTitle">
      <img src="/art/airfield.webp" loading="lazy" alt="" />
      <div>
        <small>CLIPMIND　 /　 随身课堂</small>
        <h2 id="travelTitle">把短课带在身边</h2>
        <p>
          保存本站短课、练习和知识卡片，约 10
          MB。断网时使用本机游客进度，账号和社区内容需要联网。
        </p>
        <p>
          在浏览器菜单中选择「安装」或「添加到主屏幕」，下次从桌面直接打开。
        </p>
        {worker ? (
          <div className="cmActions">
            <Action
              disabled={busy || saved === undefined}
              onClick={() => update()}
            >
              {saved ? <RefreshCw /> : <Download />}
              {busy ? "正在处理…" : saved ? "更新离线短课" : "保存离线短课"}
            </Action>
            {saved && (
              <button disabled={busy} onClick={() => update(true)}>
                移除离线短课
              </button>
            )}
          </div>
        ) : (
          <p>离线保存需要支持此功能的浏览器和 HTTPS 或本机地址。</p>
        )}
        <div role="status" data-error={failed}>
          {!busy && !failed && saved && <Check aria-hidden="true" />}
          {message || (!busy && saved ? "已保存在此浏览器。" : "")}
        </div>
      </div>
    </Sheet>
  );
}
export function OfflineStrip() {
  return (
    <div className="offlineStrip">
      <WifiOff aria-hidden="true" />
      离线短课 · 本机游客进度
      <button
        onClick={() =>
          location.pathname === "/offline.html"
            ? location.replace("/#discover")
            : location.reload()
        }
      >
        重新连接
      </button>
    </div>
  );
}
