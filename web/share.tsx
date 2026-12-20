import { useRef, useState } from "react";
import { Copy, Share2, X } from "lucide-react";
import "./share.css";

type ShareProps = {
  label: string;
  title: string;
  path: string;
  lines: string[];
  answer?: string;
};

function shareLink(path: string, here: Location = location) {
  if (here.protocol !== "http:" && here.protocol !== "https:") return null;
  const url = new URL(here.href);
  url.search = "";
  url.hash = path;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const local =
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "[::1]" ||
    host === "[::]" ||
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0$)/.test(
      host,
    );
  return { href: url.href, local };
}

export function Share({ label, title, path, lines, answer }: ShareProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [includeAnswer, setIncludeAnswer] = useState(false);
  const [status, setStatus] = useState("");
  const link = shareLink(path);
  const text = [
    title,
    ...lines,
    ...(includeAnswer && answer ? ["参考答案 · " + answer] : []),
    ...(link && !link.local ? [link.href] : []),
  ].join("\n\n");

  function open() {
    setIncludeAnswer(false);
    setStatus("");
    dialog.current?.showModal();
  }

  async function copy(
    value: string,
    field: HTMLTextAreaElement | HTMLInputElement | null,
  ) {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("已复制。");
    } catch {
      field?.focus();
      field?.select();
      setStatus("内容已选中，请使用浏览器的复制命令。");
    }
  }

  return (
    <>
      <button type="button" className="shareTrigger" onClick={open}>
        <Share2 aria-hidden="true" />
        {label}
      </button>
      <dialog ref={dialog} className="shareDialog" aria-label={label}>
        <div className="shareHeading">
          <h2>{label}</h2>
          <button
            type="button"
            aria-label="关闭分享"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        {link?.local ? (
          <p>
            当前地址只适合在本机或所在网络内打开。跨设备转发可以复制下方文字。
          </p>
        ) : link ? (
          <p>收件人需要能访问当前站点，才能打开链接。</p>
        ) : (
          <p>当前打开的是离线文件，可以复制下方文字转发。</p>
        )}
        <label className="shareField">
          分享文字
          <textarea ref={preview} readOnly value={text} />
        </label>
        {answer && (
          <label className="shareCheck">
            <input
              type="checkbox"
              checked={includeAnswer}
              onChange={(event) => {
                setIncludeAnswer(event.target.checked);
                setStatus("");
              }}
            />
            随文字附上参考答案
          </label>
        )}
        {link && (
          <label className="shareField">
            {link.local ? "本机或局域网链接" : "站点链接"}
            <input type="text" ref={address} readOnly value={link.href} />
          </label>
        )}
        <div className="shareActions">
          <button
            type="button"
            className="primary"
            onClick={() => void copy(text, preview.current)}
          >
            <Copy />
            复制文字
          </button>
          {link && (
            <button
              type="button"
              onClick={() => void copy(link.href, address.current)}
            >
              复制链接
            </button>
          )}
        </div>
        <p role="status">{status}</p>
      </dialog>
    </>
  );
}
