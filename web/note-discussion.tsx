import { useEffect, useState, type FormEvent } from "react";
import { community } from "./community-api";

type Feedback = {
  id: string;
  username: string;
  version: number;
  kind: "comment" | "correction";
  text: string;
  createdAt: string;
  resolvedIn?: number;
};

export function NoteDiscussion({
  path,
  user,
  owner,
  version,
  count,
  onCount,
}: {
  path: string;
  user: string;
  owner: boolean;
  version: number;
  count: number;
  onCount: (count: number) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="noteDiscussion"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>讨论与纠错{count > 0 ? " · " + count + " 条" : ""}</summary>
      {open && (
        <Thread
          path={path}
          user={user}
          owner={owner}
          version={version}
          onCount={onCount}
        />
      )}
    </details>
  );
}

function Thread({
  path,
  user,
  owner,
  version,
  onCount,
}: {
  path: string;
  user: string;
  owner: boolean;
  version: number;
  onCount: (count: number) => void;
}) {
  const [items, setItems] = useState<Feedback[]>();
  const [kind, setKind] = useState<Feedback["kind"]>("comment");
  const [target, setTarget] = useState<number>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    community<Feedback[]>(path)
      .then((entries) => {
        if (active) setItems(entries);
      })
      .catch(() => {
        if (active) setMessage("无法读取讨论，请关闭后重新打开。");
      });
    return () => {
      active = false;
    };
  }, [path]);

  async function perform(action: () => Promise<Feedback[]>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const entries = await action();
      setItems(entries);
      onCount(entries.length);
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，请重试。");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || !items) return;
    void perform(async () => {
      const entry = await community<Feedback>(path, "POST", {
        kind,
        text,
        version: target ?? version,
      });
      setText("");
      return items.some((item) => item.id === entry.id)
        ? items
        : [...items, entry];
    }, "反馈已发布。");
  }

  function update(item: Feedback, resolvedIn: number | null) {
    if (!items) return;
    void perform(
      async () => {
        const entry = await community<Feedback>(path + "/" + item.id, "PUT", {
          resolvedIn,
        });
        return items.map((previous) =>
          previous.id === entry.id ? entry : previous,
        );
      },
      resolvedIn ? "纠错已关联修订。" : "纠错已重新打开。",
    );
  }

  function remove(item: Feedback) {
    if (!items) return;
    void perform(async () => {
      await community(path + "/" + item.id, "DELETE");
      return items.filter((entry) => entry.id !== item.id);
    }, "反馈已删除。");
  }

  return (
    <div>
      <p role="status">
        {message ||
          (!items ? "正在加载…" : !items.length ? "还没有留言。" : "")}
      </p>
      {items?.map((item) => (
        <div key={item.id} className="communityRevision">
          <strong>{item.username}</strong>
          <small>
            {item.kind === "correction" ? "纠错" : "讨论"} · 第 {item.version}{" "}
            版{item.resolvedIn && " · 已在第 " + item.resolvedIn + " 版修正"}
          </small>
          <p>{item.text}</p>
          <div className="communityAccount">
            {owner && item.kind === "correction" && version > item.version && (
              <button
                disabled={busy}
                onClick={() => update(item, item.resolvedIn ? null : version)}
              >
                {item.resolvedIn
                  ? "重新打开纠错"
                  : "标记在第 " + version + " 版修正"}
              </button>
            )}
            {user === item.username && (
              <button disabled={busy} onClick={() => remove(item)}>
                删除反馈
              </button>
            )}
          </div>
        </div>
      ))}
      {user && items && (
        <form className="communityEditor" onSubmit={submit}>
          <div className="discussionOptions">
            <label>
              类型
              <select
                value={kind}
                disabled={busy}
                onChange={(event) =>
                  setKind(event.target.value as Feedback["kind"])
                }
              >
                <option value="comment">讨论</option>
                <option value="correction">纠错</option>
              </select>
            </label>
            <label>
              对应版本
              <select
                value={target ?? version}
                disabled={busy}
                onChange={(event) => setTarget(Number(event.target.value))}
              >
                {Array.from({ length: version }, (_, index) => (
                  <option key={index + 1} value={index + 1}>
                    第 {index + 1} 版
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            反馈内容
            <textarea
              required
              maxLength={600}
              value={text}
              disabled={busy}
              placeholder={
                kind === "correction"
                  ? "说明哪一句需要修改，可以附上判断依据。"
                  : "分享你的问题或补充说明。"
              }
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <button className="primary" disabled={busy || !text.trim()}>
            发布反馈
          </button>
        </form>
      )}
      {!user && <p>登录后可以参与讨论。</p>}
    </div>
  );
}
