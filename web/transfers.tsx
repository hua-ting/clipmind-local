import { useEffect, useRef, useState } from "react";
import {
  ArrowUpFromLine,
  CirclePause,
  Play,
  X,
  FileAudio,
  Film,
} from "lucide-react";
import "./transfers.css";

type Ticket = {
  id: string;
  name: string;
  size: number;
  partSize: number;
  hashes: Record<number, string>;
  mediaId?: string;
};
type Row = {
  key: string;
  name: string;
  size: number;
  id?: string;
  file?: File;
  done: number;
  phase: "queued" | "sending" | "paused" | "merging" | "failed";
  error?: string;
};
const storage = "clipmind.local.transfers.v1";
class FileMismatch extends Error {}
const bytes = (n: number) =>
  n < 1048576 ? Math.ceil(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";

function restore(): Row[] {
  try {
    const entries = JSON.parse(localStorage.getItem(storage) || "[]");
    return entries
      .filter(
        (r: Row) => typeof r.id === "string" && /^[a-f0-9-]{36}$/.test(r.id),
      )
      .map((r: Row) => ({ ...r, phase: "paused", file: undefined }));
  } catch {
    return [];
  }
}

async function send<T>(
  path: string,
  opts: RequestInit,
  signal?: AbortSignal,
  retry = false,
): Promise<T> {
  for (let n = 0; ; n++) {
    let res: Response;
    try {
      res = await fetch("/api/uploads" + path, {
        ...opts,
        signal,
        headers: { "X-ClipMind": "local", ...opts.headers },
      });
    } catch (e) {
      if (signal?.aborted || !retry || n >= 2) throw e;
      await new Promise((ok) => setTimeout(ok, 500 * 2 ** n));
      continue;
    }
    if (res.ok) return res.status === 204 ? (undefined as T) : await res.json();
    if (retry && n < 2 && [429, 502, 503, 504].includes(res.status)) {
      await new Promise((ok) =>
        setTimeout(
          ok,
          1000 * (Number(res.headers.get("Retry-After")) || 2 ** n),
        ),
      );
      continue;
    }
    const error = await res.json().catch(() => null);
    throw Object.assign(
      new Error(error?.message || "导入未完成，请稍后重试。"),
      { status: res.status },
    );
  }
}

async function run(
  row: Row,
  signal: AbortSignal,
  update: (patch: Partial<Row>) => void,
) {
  const file = row.file!;
  let ticket: Ticket | undefined;
  if (row.id) {
    try {
      ticket = await send<Ticket>("/" + row.id, {}, signal);
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
  if (!ticket) {
    ticket = await send<Ticket>("", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name, size: file.size }),
    });
    update({ id: ticket.id, done: 0 });
  }
  const { id, name, size, partSize, hashes } = ticket;
  if (file.name !== name || file.size !== size)
    throw new FileMismatch("请重新选择原文件。");
  for (let i = 0; i * partSize < size; i++) {
    signal.throwIfAborted();
    const chunk = file.slice(i * partSize, (i + 1) * partSize);
    const data = await crypto.subtle.digest(
      "SHA-256",
      await chunk.arrayBuffer(),
    );
    const hash = Array.from(new Uint8Array(data), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    if (hashes[i]) {
      if (hashes[i] !== hash)
        throw new FileMismatch(
          "已传部分与当前文件不同。请选择原文件，或放弃后重新导入。",
        );
    } else {
      await send(
        "/" + id + "/" + i,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Part-SHA256": hash,
          },
          body: chunk,
        },
        signal,
        true,
      );
    }
    update({ done: Math.min((i + 1) * partSize, size) });
  }
  signal.throwIfAborted();
  update({ phase: "merging" });
  return await send<{ id: string }>(
    "/" + id + "/complete",
    { method: "POST" },
    signal,
    true,
  );
}

export function useTransfers(complete: (name: string, id: string) => void) {
  const [rows, setRows] = useState<Row[]>(restore);
  const running = useRef<AbortController | null>(null);
  const [notice, warn] = useState("");
  const done = useRef(complete);
  useEffect(() => {
    done.current = complete;
  });
  useEffect(() => () => running.current?.abort(), []);
  function patch(key: string, fields: Partial<Row>) {
    setRows((list) =>
      list.map((r) => (r.key === key ? { ...r, ...fields } : r)),
    );
  }
  function remove(key: string) {
    setRows((list) => list.filter((r) => r.key !== key));
  }
  useEffect(() => {
    try {
      localStorage.setItem(
        storage,
        JSON.stringify(
          rows
            .filter((r) => r.id)
            .map(({ key, id, name, size, done }) => ({
              key,
              id,
              name,
              size,
              done,
            })),
        ),
      );
    } catch {
      warn("当前浏览器无法保存续传记录，请保留这个页面。");
    }
    const row = rows.find((r) => r.phase === "queued" && r.file);
    if (running.current || !row) return;
    const controller = new AbortController();
    running.current = controller;
    patch(row.key, { phase: "sending", error: "" });
    run(row, controller.signal, (fields) => patch(row.key, fields))
      .then((media) => {
        remove(row.key);
        done.current(row.name, media.id);
      })
      .catch((e) =>
        patch(
          row.key,
          controller.signal.aborted
            ? { phase: "paused" }
            : {
                phase: "failed",
                file: e instanceof FileMismatch ? undefined : row.file,
                error:
                  e instanceof TypeError
                    ? "连接中断，请检查本机服务后继续。"
                    : e.message,
              },
        ),
      )
      .finally(() => {
        running.current = null;
        setRows((list) => [...list]);
      });
  }, [rows]);
  function add(files: File[]) {
    warn("");
    const valid = files.filter(
      (f) =>
        /\.(mp3|m4a|mp4)$/i.test(f.name) &&
        f.size > 0 &&
        f.size <= 2 * 1024 ** 3,
    );
    if (valid.length !== files.length)
      warn("仅支持不超过 2 GB 的非空 MP4、MP3 或 M4A。");
    setRows((list) => {
      const next = [...list];
      for (const file of valid) {
        const key = JSON.stringify([file.name, file.size]);
        const i = next.findIndex((r) => r.key === key);
        if (i < 0)
          next.push({
            key,
            name: file.name,
            size: file.size,
            file,
            done: 0,
            phase: "queued",
          });
        else if (["paused", "failed"].includes(next[i].phase))
          next[i] = { ...next[i], file, phase: "queued" };
      }
      return next;
    });
  }
  async function discard(row: Row) {
    try {
      if (row.id) await send("/" + row.id, { method: "DELETE" });
      remove(row.key);
    } catch {
      warn("无法清除分片，请在本机服务恢复后重试。");
    }
  }
  const labels = {
    queued: "等待导入",
    sending: "校验与传输",
    merging: "合并文件",
    paused: "已暂停",
    failed: "等待重试",
  };
  const panel = (
    <div className="transferList">
      {notice && <p role="status">{notice}</p>}
      {rows.map((r) => {
        const active = r.phase === "sending" || r.phase === "queued";
        const Icon = /\.mp4$/i.test(r.name) ? Film : FileAudio;
        return (
          <section key={r.key} className="transfer">
            <span className="transferStamp">
              <Icon />
            </span>
            <div className="transferInfo">
              <h3>{r.name}</h3>
              <div>
                {labels[r.phase]} · {bytes(r.done)} / {bytes(r.size)}
              </div>
              <progress
                max={r.size}
                value={r.done}
                aria-label={r.name + " 导入进度"}
              />
              {r.error && <p role="alert">{r.error}</p>}
            </div>
            <div className="transferActions">
              {active ? (
                <button
                  onClick={() =>
                    r.phase === "sending"
                      ? running.current?.abort()
                      : patch(r.key, { phase: "paused" })
                  }
                >
                  <CirclePause />
                  暂停
                </button>
              ) : (
                r.phase !== "merging" && (
                  <>
                    <button
                      className="discardTransfer"
                      onClick={() => discard(r)}
                    >
                      <X />
                      放弃
                    </button>
                    {r.file ? (
                      <button onClick={() => patch(r.key, { phase: "queued" })}>
                        <Play />
                        继续
                      </button>
                    ) : (
                      <label className="transferPick">
                        <ArrowUpFromLine />
                        选择原文件
                        <input
                          type="file"
                          accept=".mp4,.mp3,.m4a"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (
                              file &&
                              file.name === r.name &&
                              file.size === r.size
                            )
                              add([file]);
                            else if (file)
                              warn("请选回「" + r.name + "」继续传输。");
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </>
                )
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
  return { panel, add, count: rows.length };
}
