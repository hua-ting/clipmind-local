import { useState, useEffect, useRef } from "react";
import {
  RotateCcw,
  Lightbulb,
  BadgeCheck,
  PencilLine,
  ArrowRight,
  Camera as CameraIcon,
  Table2,
  MessagesSquare,
} from "lucide-react";
import { type Exercise, practiceMap, scenes } from "./practice-map";
import type { Course } from "./courses";
import { type Hub, promptLogin } from "./hub";
import { Camera } from "./camera";
import { total, rows } from "./ledger";
import "./lab.css";
export type LabProps = {
  spec: Exercise;
  respond: (ok: boolean, message: string) => void;
};

function Sheet({ spec, respond }: LabProps) {
  const entry = spec.mode === "entry",
    grouped = spec.mode === "category";
  const [cells, edit] = useState(
    entry ? ["18", "6", ""] : ["18", "6", "22", "10"],
  );
  const [fx, formula] = useState(
    entry
      ? "=SUM(C2:C4)"
      : grouped
        ? '=SUMIF(B2:B5,"交通",C2:C5)'
        : "=SUM(C2:C4)",
  );
  const result = total(cells, fx);
  function update(next: string[], expr: string) {
    edit(next);
    formula(expr);
    const r = total(next, expr);
    if (r.error || !r.value)
      return respond(false, r.error || "检查金额和范围。");
    const ok = entry
      ? Number(next[2]) === 22
      : r.full && (grouped ? r.category === "餐饮" : !r.category);
    respond(
      !!ok,
      ok
        ? "计算正确，结果为 ¥" +
            r.value +
            "。改动任一参与计算的金额，看看结果如何变化。"
        : entry
          ? "第三笔餐费是 22 元。"
          : !r.full
            ? "对照高亮的行，检查还有哪一笔没有算进去。"
            : grouped
              ? "条件应选餐饮，两列范围要一致。"
              : "要算全部支出，请使用 SUM。",
    );
  }
  return (
    <div className="worksheet">
      <table>
        <thead>
          <tr>
            <th></th>
            <th>A 日期</th>
            <th>B 类别</th>
            <th>C 金额</th>
          </tr>
        </thead>
        <tbody>
          {cells.map((v, i) => (
            <tr key={i} data-used={!!result.used?.includes(i)}>
              <th>{i + 2}</th>
              <td>{rows[i][0]}</td>
              <td>{rows[i][1]}</td>
              <td>
                <input
                  inputMode="decimal"
                  aria-label={"C" + (i + 2) + " 金额"}
                  value={v}
                  placeholder="填金额"
                  maxLength={12}
                  onChange={(e) =>
                    update(
                      cells.map((c, j) => (j === i ? e.target.value : c)),
                      fx,
                    )
                  }
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="formula">
        <label>
          E2　<i>ƒx</i>
          <input
            value={fx}
            aria-label="E2 公式"
            readOnly={entry}
            spellCheck={false}
            maxLength={90}
            onChange={(e) => update(cells, e.target.value)}
          />
        </label>
        <output aria-label="合计">
          {result.value ? "¥" + result.value : "—"}
        </output>
      </div>
      <small>
        高亮表示参与求和的行。{entry ? "" : "练习表支持 SUM 和 SUMIF。"}
      </small>
    </div>
  );
}
function Conversation({ spec, respond }: LabProps) {
  const [at, step] = useState(0);
  const [spoken, say] = useState<string[]>([]);
  const [chosen, pick] = useState<number>();
  const [translate, show] = useState(false);
  if (spec.kind !== "conversation") return null;
  const scene = scenes[spec.mode];
  const current = scene.turns[at];
  return (
    <div className="dialogue">
      <div className={"sceneCover " + spec.mode}>
        <strong>{scene.place}</strong>
        <span>
          对话 {Math.min(at + 1, scene.turns.length)} / {scene.turns.length}
        </span>
      </div>
      {spoken.map((line, i) => (
        <div
          key={i}
          lang="en"
          className={"chatLine " + (i % 2 ? "spoken" : "")}
        >
          {line}
        </div>
      ))}
      {current && (
        <>
          <div className="chatLine" lang="en">
            {current[0]}
          </div>
          <button
            className="translation"
            onClick={() => show(!translate)}
            aria-expanded={translate}
          >
            {translate ? current[1] : "看看中文意思"}
          </button>
          <div className="replyList">
            {current[2].map(([reply, tip], index) => (
              <button
                key={reply}
                lang="en"
                aria-pressed={chosen === index}
                onClick={() => {
                  if (index !== current[3]) {
                    pick(index);
                    respond(false, tip);
                    return;
                  }
                  say([...spoken, current[0], reply]);
                  show(false);
                  pick(undefined);
                  step(at + 1);
                  respond(at + 1 === scene.turns.length, tip);
                }}
              >
                {reply}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
const widgets = { camera: Camera, sheet: Sheet, conversation: Conversation };
const glyphs = {
  camera: CameraIcon,
  sheet: Table2,
  conversation: MessagesSquare,
};
function Practice({
  spec,
  measure,
}: {
  spec: Exercise;
  measure: (ok: boolean) => void;
}) {
  const last = useRef<boolean | undefined>(undefined);
  const [stamp, reset] = useState(0),
    [hint, show] = useState(false);
  const [reply, tell] = useState<{ ok: boolean; message: string }>();
  const Widget = widgets[spec.kind],
    Icon = glyphs[spec.kind];
  return (
    <section className="microLab" aria-label={spec.title} data-kind={spec.kind}>
      <div className="labTop">
        <Icon />
        <strong>{spec.title}</strong>
        <button
          onClick={() => {
            reset(stamp + 1);
            show(false);
            tell(undefined);
          }}
        >
          <RotateCcw />
          重来
        </button>
      </div>
      <p>{spec.goal}</p>
      <Widget
        spec={spec}
        key={stamp}
        respond={(ok, message) => {
          tell({ ok, message });
          if (last.current === undefined || (!last.current && ok)) {
            last.current = ok;
            measure(ok);
          }
        }}
      />
      <div className="labFoot">
        <button aria-expanded={hint} onClick={() => show(!hint)}>
          <Lightbulb />
          {hint ? "收起提示" : "给我提示"}
        </button>
        <div role="status" data-done={reply?.ok}>
          {reply?.ok && <BadgeCheck />}
          {reply?.message || "试一试，随时可以重来。"}
        </div>
      </div>
      {hint && <p className="labHint">{spec.hint}</p>}
    </section>
  );
}

export function Lab({
  course,
  index,
  hub,
  offline,
}: {
  course: Course;
  index: number;
  hub: Hub;
  offline: boolean;
}) {
  const [scene, switchScene] = useState<"" | "airport" | "hotel">("");
  const config = practiceMap[course.id]?.[index];
  if (!config) return null;
  const s = scenes[scene];
  const spec: Exercise =
    config.kind === "conversation" && scene && s
      ? {
          kind: "conversation",
          mode: scene,
          title: s.place,
          goal: s.goal!,
          hint: s.hint!,
        }
      : config;
  return (
    <div className="labGroup">
      {config.kind === "conversation" && (
        <div className="scenarioBar">
          {[
            ["", "咖啡馆"],
            ["airport", "机场"],
            ["hotel", "酒店"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={id === scene}
              onClick={() => switchScene(id as "" | "airport" | "hotel")}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <Practice
        key={hub.user + scene + spec.mode}
        spec={spec}
        measure={(ok) => {
          if (!offline) void hub.signal(course.id + "/" + index, ok);
        }}
      />
      {index === course.lessons.length - 1 && !offline && (
        <Assignment hub={hub} course={course} />
      )}
    </div>
  );
}
const assignments: Record<string, string> = {
  photo: "选一张窗边静物照，记下光从哪里来、留白放在哪一侧。",
  sheet: "记录你的支出合计和分类公式，也可以附上一张使用示例数据的截图。",
  english: "写下一段旅行对话，可以附上自己的录音。",
};
function Assignment({ hub, course }: { hub: Hub; course: Course }) {
  const picker = useRef<HTMLInputElement>(null);
  const [note, write] = useState(""),
    [file, choose] = useState<File>();
  const [error, tell] = useState(""),
    [busy, wait] = useState(false),
    [saved, done] = useState(false);
  useEffect(() => {
    if (!hub.user) {
      write("");
      choose(undefined);
      done(false);
      tell("");
      if (picker.current) picker.current.value = "";
    }
  }, [hub.user]);
  async function submit() {
    if (!hub.user) {
      promptLogin();
      return;
    }
    if (busy || !note.trim()) return;
    wait(true);
    tell("");
    try {
      if (file && (file.size > 3000000 || !file.size))
        throw Error("附件应大于零且不超过 3 MB。");
      const data = file ? await readAttachment(file) : undefined;
      const result = await hub.change("work", {
        course: course.id,
        title: course.title + " · 实践作业",
        text: note.trim(),
        mime: file?.type,
        media: data,
        published: false,
      });
      if (result) done(true);
      else tell("暂时没有保存，请稍后重试。");
    } catch (e) {
      tell(e instanceof Error ? e.message : "读取文件失败。");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="assignment">
      <summary>
        <PencilLine />
        提交实践作业 <small>选做 · 仅自己可见</small>
      </summary>
      {saved ? (
        <a href="#portfolio">
          已保存，去学习成果查看 <ArrowRight />
        </a>
      ) : (
        <>
          <p>{assignments[course.id]}</p>
          <label>
            我的实践心得
            <textarea
              rows={3}
              maxLength={1200}
              value={note}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <label>
            附件（可选，最多 3 MB）
            <input
              ref={picker}
              type="file"
              accept={
                course.id === "english"
                  ? "audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm"
                  : "image/webp,image/png,image/jpeg"
              }
              onChange={(e) => choose(e.target.files?.[0])}
            />
          </label>
          <small>
            原文件会保留在当前服务中。请检查定位信息，避免包含个人资料。
          </small>
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            disabled={busy || hub.busy || (!!hub.user && !note.trim())}
            onClick={submit}
          >
            {hub.user ? "保存为私密作品" : "登录后保存作品"}
          </button>
        </>
      )}
    </details>
  );
}
export function readAttachment(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("无法读取附件，请重新选择。"));
    reader.readAsDataURL(file);
  });
}
