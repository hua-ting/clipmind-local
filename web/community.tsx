import {
  anchorLabel,
  formatTimecode,
  parseTimecode,
  timedSource,
  type CourseAnchor,
} from "./course-anchor";
import { Share } from "./share";
import { ThumbsUp } from "lucide-react";
import { community } from "./community-api";
import { NoteDiscussion } from "./note-discussion";
import { promptLogin } from "./hub";
import { useEffect, useState } from "react";
import "./community.css";

export type ShareDraft = CourseAnchor & {
  chapter: number;
  summary: string;
  noteId?: string;
  timecode?: string;
};
type Revision = ShareDraft & { savedAt: string };
type SharedNote = ShareDraft & {
  id: string;
  author: string;
  editable: boolean;
  withdrawn: boolean;
  revisions: Revision[];
  feedbackCount: number;
  contributor?: string;
  helpfulCount: number;
  helpful: boolean;
};

type CommunityCourse = {
  id: string;
  title: string;
  chapters: string[];
  recommendation?: { id: string; url: string };
};

function notePayload(value: ShareDraft) {
  return {
    chapter: value.chapter,
    summary: value.summary,
    chapterTitle: value.chapterTitle,
    second:
      value.timecode === undefined
        ? value.second
        : parseTimecode(value.timecode),
  };
}

function ExternalSource({
  url,
  anchor,
}: {
  url: string;
  anchor: CourseAnchor;
}) {
  const timed = timedSource(url, anchor.second);
  const label = anchorLabel(anchor);
  return (
    <div className="externalAnchor">
      {label && <span>{label}</span>}
      <a href={timed ?? url} target="_blank" rel="noopener noreferrer">
        {timed ? "跳到视频时间点" : "查看原课程"}
      </a>
      {!timed && anchor.second !== undefined && (
        <small>请在原站拖动到该时间</small>
      )}
    </div>
  );
}

export function CourseCommunity({
  course,
  draft,
  onDraft,
  focusNote,
  user,
}: {
  course: CommunityCourse;
  draft: ShareDraft | undefined;
  onDraft: (draft?: ShareDraft) => void;
  focusNote?: string;
  user: string;
}) {
  const endpoint = "notes/" + course.id;
  const timecode =
    draft?.timecode ??
    (draft?.second === undefined ? "" : formatTimecode(draft.second));
  const invalidTimecode =
    timecode.trim() !== "" && parseTimecode(timecode) === undefined;
  const sourceUrl = course.recommendation?.url;

  const [order, setOrder] = useState("recent");
  const [notes, setNotes] = useState<SharedNote[]>([]);
  const [editTarget, setEditing] = useState<SharedNote>();
  const editing =
    editTarget && draft?.noteId === editTarget.id ? editTarget : undefined;
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    community<SharedNote[]>(endpoint)
      .then((items) => {
        if (!active) return;
        setNotes(items);
      })
      .catch(() => {
        if (active) setMessage("无法加载共享笔记，请刷新后重试。");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);

  const linkedNote = !!focusNote && notes.some((note) => note.id === focusNote);
  useEffect(() => {
    if (linkedNote)
      document
        .getElementById("shared-note-" + focusNote)
        ?.scrollIntoView({ block: "center" });
  }, [focusNote, linkedNote]);

  const displayedNotes =
    order === "helpful"
      ? [...notes].sort((a, b) => b.helpfulCount - a.helpfulCount)
      : notes;
  async function perform(action: () => Promise<void>) {
    setSending(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，请重试。");
    } finally {
      setSending(false);
    }
  }

  async function changeNote(
    note: SharedNote,
    value: ShareDraft,
    withdrawn: boolean,
  ) {
    const result = await community<SharedNote>(
      endpoint + "/" + note.id,
      "PUT",
      {
        ...notePayload(value),
        withdrawn,
        wasWithdrawn: note.withdrawn,
        version: note.revisions.length,
      },
    );
    setNotes((current) =>
      current.map((item) => (item.id === result.id ? result : item)),
    );
  }

  function publish() {
    if (!draft || !user || sending || invalidTimecode) return;
    void perform(async () => {
      if (editing) await changeNote(editing, draft, false);
      else {
        const result = await community<SharedNote>(
          endpoint,
          "POST",
          notePayload(draft),
        );
        setNotes((current) => [
          result,
          ...current.filter((note) => note.id !== result.id),
        ]);
      }
      onDraft();
      setEditing(undefined);
      setMessage("笔记已发布。");
    });
  }

  return (
    <section className="courseCommunity" id="course-community">
      <div className="communityHeading">
        <h2>共享笔记</h2>
        {!draft && (
          <button
            disabled={loading || sending}
            onClick={() => {
              onDraft({ chapter: 0, summary: "" });
            }}
          >
            写一份笔记
          </button>
        )}
      </div>
      {draft && (
        <div className="communityEditor">
          <p>
            {user
              ? "以 " + user + " 的身份公开分享。公开版本可在历史中查看。"
              : "登录后可发布，当前摘要会保留在编辑区。"}
          </p>
          {!course.recommendation && (
            <label>
              章节
              <select
                value={draft.chapter}
                disabled={sending}
                onChange={(event) =>
                  onDraft({ ...draft, chapter: Number(event.target.value) })
                }
              >
                {course.chapters.map((name, index) => (
                  <option key={name} value={index}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {sourceUrl && (
            <div className="communityAnchorFields">
              <label>
                章节名称（可选）
                <input
                  maxLength={80}
                  value={draft.chapterTitle ?? ""}
                  placeholder="如第 2 章　设置相机"
                  disabled={sending}
                  onChange={(event) =>
                    onDraft({ ...draft, chapterTitle: event.target.value })
                  }
                />
              </label>
              <label>
                视频时间点（可选）
                <input
                  value={timecode}
                  maxLength={10}
                  placeholder="如 12:35 或 1:02:35"
                  disabled={sending}
                  aria-invalid={invalidTimecode}
                  onChange={(event) =>
                    onDraft({ ...draft, timecode: event.target.value })
                  }
                />
              </label>
              {invalidTimecode && (
                <p role="alert">
                  请输入分:秒或时:分:秒，例如 12:35 或 1:02:35。
                </p>
              )}
            </div>
          )}
          <label>
            公开摘要
            <textarea
              value={draft.summary}
              maxLength={600}
              disabled={sending}
              onChange={(event) =>
                onDraft({ ...draft, summary: event.target.value })
              }
            />
          </label>
          <div className="communityHeading">
            <button
              disabled={sending}
              onClick={() => {
                onDraft();
                setEditing(undefined);
                setMessage("");
              }}
            >
              取消
            </button>
            {user ? (
              <button
                className="primary"
                disabled={
                  sending ||
                  invalidTimecode ||
                  !draft.summary.trim() ||
                  draft.summary.length > 600
                }
                onClick={publish}
              >
                {editing ? "发布修订" : "公开发布"}
              </button>
            ) : (
              <button
                className="primary"
                disabled={sending || loading}
                onClick={promptLogin}
              >
                登录后发布
              </button>
            )}
          </div>
        </div>
      )}
      <p role="status">
        {message ||
          (loading
            ? "正在读取…"
            : !notes.length
              ? "这门课还没有共享笔记。"
              : "")}
      </p>
      {focusNote && !loading && !linkedNote && (
        <p role="status">链接所指的笔记不可见。</p>
      )}
      {notes.length > 1 && (
        <label className="communitySort">
          排序
          <select
            value={order}
            onChange={(event) => setOrder(event.target.value)}
          >
            <option value="recent">最新发布</option>
            <option value="helpful">最多人觉得有帮助</option>
          </select>
        </label>
      )}
      {displayedNotes.map((note) => (
        <article
          key={note.id}
          id={"shared-note-" + note.id}
          className={
            "sharedNote" + (note.id === focusNote ? " linkedNote" : "")
          }
        >
          {sourceUrl ? (
            <ExternalSource url={sourceUrl} anchor={note} />
          ) : (
            <a href={"#course/" + course.id + "/" + note.chapter}>
              {course.chapters[note.chapter]}
            </a>
          )}
          <small>
            {note.contributor && !note.withdrawn ? (
              <a href={"#contributor/" + encodeURIComponent(note.contributor)}>
                {note.author}
              </a>
            ) : (
              note.author
            )}{" "}
            · {note.withdrawn ? "已撤回" : "公开"} · 第 {note.revisions.length}{" "}
            版
          </small>
          <p>{note.summary}</p>
          {!note.withdrawn && (
            <div className="noteShareActions">
              <button
                className="helpfulNote"
                aria-pressed={note.helpful}
                disabled={sending || !user || note.editable}
                onClick={() =>
                  void perform(async () => {
                    const result = await community<
                      Pick<SharedNote, "helpful" | "helpfulCount">
                    >(endpoint + "/" + note.id + "/helpful", "PUT", {
                      helpful: !note.helpful,
                    });
                    setNotes((current) =>
                      current.map((item) =>
                        item.id === note.id ? { ...item, ...result } : item,
                      ),
                    );
                  })
                }
              >
                <ThumbsUp aria-hidden="true" />{" "}
                {note.helpful ? "已标记有帮助" : "有帮助"} · {note.helpfulCount}
              </button>
              <Share
                label="分享笔记"
                title={
                  course.recommendation
                    ? course.title + " · 学习笔记"
                    : course.title + " · " + course.chapters[note.chapter]
                }
                path={
                  (course.recommendation
                    ? "recommendations/" + course.recommendation.id
                    : "course/" + course.id) +
                  "/note/" +
                  note.id
                }
                lines={[
                  note.author + " · 第 " + note.revisions.length + " 版",
                  note.summary,
                  ...(sourceUrl && anchorLabel(note)
                    ? ["课程定位 · " + anchorLabel(note)]
                    : []),
                  ...(sourceUrl
                    ? [timedSource(sourceUrl, note.second) ?? sourceUrl]
                    : []),
                ]}
              />
            </div>
          )}
          {note.revisions.length > 1 && (
            <details>
              <summary>查看版本历史</summary>
              {[...note.revisions].reverse().map((version, index) => (
                <div key={index} className="communityRevision">
                  <small>
                    第 {note.revisions.length - index} 版 ·{" "}
                    {new Date(version.savedAt).toLocaleString()} ·{" "}
                    {sourceUrl ? "" : course.chapters[version.chapter]}
                  </small>
                  {sourceUrl && (
                    <ExternalSource url={sourceUrl} anchor={version} />
                  )}
                  <p>{version.summary}</p>
                </div>
              ))}
            </details>
          )}
          {!note.withdrawn && (
            <NoteDiscussion
              key={user}
              path={endpoint + "/" + note.id + "/feedback"}
              user={user}
              owner={note.editable}
              version={note.revisions.length}
              count={note.feedbackCount}
              onCount={(count) =>
                setNotes((current) =>
                  current.map((item) =>
                    item.id === note.id
                      ? { ...item, feedbackCount: count }
                      : item,
                  ),
                )
              }
            />
          )}
          {note.editable && (
            <div className="communityAccount">
              <button
                disabled={sending}
                onClick={() => {
                  setEditing(note);
                  onDraft({
                    chapter: note.chapter,
                    summary: note.summary,
                    chapterTitle: note.chapterTitle,
                    second: note.second,
                    noteId: note.id,
                  });
                  requestAnimationFrame(() =>
                    document
                      .getElementById("course-community")
                      ?.scrollIntoView(),
                  );
                }}
              >
                {note.withdrawn ? "编辑并重新发布" : "编辑笔记"}
              </button>
              {!note.withdrawn && (
                <button
                  disabled={sending}
                  onClick={() =>
                    void perform(async () => {
                      await changeNote(note, note, true);
                      if (editing?.id === note.id) {
                        setEditing(undefined);
                        onDraft();
                      }
                      setMessage("笔记已撤回。");
                    })
                  }
                >
                  撤回笔记
                </button>
              )}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
