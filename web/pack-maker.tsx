import { useState, useEffect, useRef } from "react";
import { courses } from "./courses";
import { formatTimecode, parseTimecode } from "./course-anchor";
import {
  getMaterial,
  promptLogin,
  type Hub,
  type Material,
  type Chapter,
  type Segment,
} from "./hub";
import { samplePack } from "./starter";
import { SimilarNotice } from "./pack-feedback";
import { PackPreview } from "./packs";
import { AnalysisUsage } from "./analysis-usage";

const blank: Chapter = {
  name: "",
  note: "",
  card: "",
  answer: "",
  quiz: "",
  solution: "",
  exercise: "",
  faq: "",
  resource: "",
};
const fields = {
  note: "章节笔记",
  card: "知识卡片 · 正面",
  answer: "卡片答案",
  quiz: "自测题",
  solution: "自测参考答案",
  exercise: "实践练习",
  faq: "难点与常见问题",
  resource: "补充资料",
};
const groups = {
  note: ["note"],
  card: ["card", "answer"],
  quiz: ["quiz", "solution"],
  exercise: ["exercise"],
  faq: ["faq"],
  resource: ["resource"],
} as const;
type Group = keyof typeof groups;
const weakPrompt = (c: Chapter) =>
  [c.card, c.quiz].some(
    (value) =>
      value.trim() &&
      (value.trim().length < 3 || /^[\s0-9A-D.、。]+$/i.test(value)),
  );
const groupList = Object.keys(groups) as Group[];
function parseSource(text: string): Segment[] {
  const blocks = text
    .replace(/\r/g, "")
    .trim()
    .split(/\n\s*\n/);
  const parts: Segment[] = [];
  for (const b of blocks) {
    const lines = b.split("\n");
    const time = lines.findIndex((l) => l.includes("-->"));
    const second =
      time < 0
        ? undefined
        : parseTimecode(lines[time].trim().split(/[., ]/)[0]);
    const words = lines
      .slice(time + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!words || words === "WEBVTT") continue;
    const last = parts.at(-1);
    if (
      last &&
      time >= 0 &&
      words.length + last.text.length < 1600 &&
      (second ?? 0) - (last.second ?? 0) < 240
    ) {
      last.text += "\n" + words;
      continue;
    }
    for (let i = 0; i < words.length; i += 2000)
      parts.push({
        name: "材料 " + (parts.length + 1),
        text: words.slice(i, i + 2000),
        second,
      });
  }
  return parts;
}
async function imageData(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw Error("画面不可读，请重新选择。");
  const blob = await r.blob();
  if (blob.size > 2000000) throw Error("画面超过 2 MB，请选择其他帧。");
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("画面读取失败"));
    reader.readAsDataURL(blob);
  });
}
function Generator({
  hub,
  initial,
  course,
  add,
  remaining,
  onBusy,
}: {
  hub: Hub;
  onBusy: (value: boolean) => void;
  initial: Segment[];
  course: string;
  add: (part: Chapter, ai: boolean) => void;
  remaining: number;
}) {
  const [parts, setParts] = useState(initial);
  const [matches, match] = useState<string[]>([]);

  async function inspect() {
    lock(true);
    onBusy(true);
    try {
      const response = await fetch("/api/community/analysis/matches", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-ClipMind": "local" },
        body: JSON.stringify({
          username: hub.user,
          course,
          parts: parts.slice(index, index + 30).map((s) => s.text),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.message);
      match(data);
      notify("");
    } catch (e) {
      notify(e instanceof Error ? e.message : "无法核对材料，请重试。");
    } finally {
      lock(false);
      onBusy(false);
    }
  }
  const [index, select] = useState(0);
  const [input, write] = useState("");
  const [engine, choose] = useState("ollama");
  const [models, options] = useState<string[]>([]);
  const [model, pick] = useState("");
  const [secret, key] = useState("");
  const [confirmed, confirm] = useState(false);
  const [vision, see] = useState(false);
  const [status, notify] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => match([]), [parts, index, course, vision]);
  const cancel = useRef(false);
  const imported = useRef(false);
  useEffect(() => {
    if (!imported.current) {
      setParts(initial);
      select(0);
      see(false);
    }
    confirm(false);
  }, [course]);
  useEffect(
    () => () => {
      cancel.current = true;
    },
    [],
  );
  const cloud = engine === "deepseek";
  const selected = parts[index];
  const refresh = async () => {
    try {
      const res = await fetch("/api/study/models");
      const body = await res.json();
      if (!res.ok) throw Error(body.message);
      options(body.models);
      pick(body.models[0] || "");
      notify(body.models.length ? "" : "本机暂无可用模型。");
    } catch {
      notify("请先启动本机 Ollama 并安装模型。");
    }
  };
  function importText(text: string) {
    const result = parseSource(text);
    imported.current = true;
    setParts(result);
    select(0);
    confirm(false);
    see(false);
    notify("已分成 " + result.length + " 段，请核对后选择要生成的材料。");
  }
  async function generate(batch: boolean, reuseOnly = false) {
    const list = batch
      ? reuseOnly
        ? parts
            .slice(index, index + 30)
            .filter((_, i) => ["own", "shared"].includes(matches[i]))
            .slice(0, remaining)
        : parts.slice(index, index + remaining)
      : [selected];
    if (
      (!model && !reuseOnly) ||
      !course ||
      !remaining ||
      !list.length ||
      list.some((s) => !s?.text.trim() || s.text.length > 2200)
    ) {
      notify(
        "请先关联课程，每段选文需为 1 至 2200 字。生成新内容还需选择模型。",
      );
      return;
    }
    cancel.current = false;
    lock(true);
    onBusy(true);
    try {
      let done = 0;
      let incomplete = 0;
      let reused = 0;
      let credit = "";
      for (const item of list) {
        if (cancel.current) break;
        notify(
          "正在整理第 " +
            (done + 1) +
            " / " +
            list.length +
            " 段，生成内容需要人工核对。",
        );
        const image =
          !cloud && vision && item.frame
            ? await imageData(item.frame)
            : undefined;
        if (cancel.current) break;
        const result = await fetch(
          "/api/community/analysis/" + (reuseOnly ? "reuse" : "generate"),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-ClipMind": "local",
              ...(cloud && !reuseOnly ? { "X-Study-Key": secret } : {}),
            },
            body: JSON.stringify({
              text: item.text,
              course,
              username: hub.user,
              provider: engine,
              model,
              pack: true,
              image,
              confirmed: cloud && confirmed,
            }),
          },
        );
        const answer = await result.json();
        if (!result.ok) throw Error(answer.message);
        const r = answer.chapter;
        if (answer.origin !== "generated") reused++;
        if (!batch)
          credit =
            (answer.credit
              ? "来自 " +
                answer.credit.owner +
                " · v" +
                answer.credit.version +
                "，"
              : "") +
            answer.model +
            " · " +
            answer.recipe +
            "。";
        if (cancel.current) break;
        if (weakPrompt(r)) incomplete++;
        add(
          {
            ...blank,
            ...r,
            analysisId: answer.analysisId,
            provider: answer.provider,
            model: answer.model,
            recipe: answer.recipe,
            credit: answer.credit,
            name: r.name.slice(0, 100),
            second: item.second,
            lesson: item.lesson,
          },
          true,
        );
        done++;
      }
      match([]);
      notify(
        "已加入 " +
          done +
          " 章，复用或合并 " +
          reused +
          " 章。" +
          credit +
          "请逐项核对，尤其检查卡片、题目和答案是否匹配。" +
          (incomplete
            ? "有 " + incomplete + " 章的题干疑似不完整，请修改后再发布。"
            : ""),
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "生成未完成，请重试。");
    } finally {
      lock(false);
      void hub.reload();
      onBusy(false);
      confirm(false);
      key("");
    }
  }
  return (
    <details className="cmGenerator" open={!!initial[0]?.frame}>
      <summary>导入字幕、文字或工作台片段 · 可选 AI 整理</summary>
      <p>
        可直接把选文加入章节，也可让 AI 生成可编辑的草稿。每段最多 2200
        字，每包最多 30 章。发布前请检查资料授权和私人信息。
      </p>
      <fieldset disabled={busy}>
        <label>
          导入 TXT、SRT、VTT 或 Markdown
          <input
            type="file"
            accept=".txt,.srt,.vtt,.md"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 1000000) {
                notify("请导入 1 MB 内的文本文件。");
                return;
              }
              try {
                importText(await f.text());
              } catch {
                notify("读取失败，请换用 UTF-8 文本。");
              }
            }}
          />
        </label>
        <textarea
          aria-label="原始材料"
          placeholder="也可以粘贴文本，用空行分章"
          value={input}
          onChange={(e) => write(e.target.value)}
          maxLength={100000}
        />
        <button
          type="button"
          disabled={!input.trim()}
          onClick={() => importText(input)}
        >
          按段拆分
        </button>
        {selected && (
          <>
            <label>
              选择材料
              <select
                value={index}
                onChange={(e) => {
                  select(+e.target.value);
                  confirm(false);
                  see(false);
                }}
              >
                {parts.map((item, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {item.name}{" "}
                    {item.second !== undefined && formatTimecode(item.second)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              发送前核对选文（{selected.text.length} 字）
              <textarea
                rows={5}
                value={selected.text}
                onChange={(e) => {
                  setParts(
                    parts.map((s, i) =>
                      i === index ? { ...s, text: e.target.value } : s,
                    ),
                  );
                  confirm(false);
                }}
              />
            </label>
            <button
              type="button"
              disabled={
                !remaining ||
                !selected.text.trim() ||
                selected.text.length > 2200
              }
              onClick={() => {
                add(
                  {
                    ...blank,
                    name: selected.name.slice(0, 100),
                    note: selected.text.trim(),
                    second: selected.second,
                    lesson: selected.lesson,
                  },
                  false,
                );
                notify("已将选文加入章节，未调用模型。请核对章节标题和笔记。");
              }}
            >
              直接用选文创建章节
            </button>
          </>
        )}
        <div className="cmActions">
          <label>
            模型服务
            <select
              value={engine}
              onChange={(e) => {
                const v = e.target.value;
                choose(v);
                pick(v === "deepseek" ? "deepseek-flash" : models[0] || "");
                see(false);
                confirm(false);
                key("");
              }}
            >
              <option value="ollama">本地 Ollama</option>
              <option value="deepseek">DeepSeek 文本</option>
            </select>
          </label>
          {!cloud && (
            <button type="button" onClick={refresh}>
              读取本机模型
            </button>
          )}
          <label>
            模型
            <select value={model} onChange={(e) => pick(e.target.value)}>
              {(cloud ? ["deepseek-flash", "deepseek-v4-pro"] : models).map(
                (m) => (
                  <option key={m}>{m}</option>
                ),
              )}
            </select>
          </label>
        </div>
        {!cloud && selected?.frame && (
          <>
            <img src={selected.frame} alt="待核对的本地视频帧" />
            <label>
              <input
                type="checkbox"
                checked={vision}
                onChange={(e) => see(e.target.checked)}
              />
              同时向本机视觉模型发送这张画面
            </label>
          </>
        )}
        {cloud && (
          <>
            <label>
              DeepSeek API Key
              <input
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(e) => key(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              同意发送以上选文到 DeepSeek，可能产生费用
            </label>
          </>
        )}
      </fieldset>
      <p>
        核对选文能查找个人缓存和获准复用的社区章节，不会调用模型。生成时会自动匹配同一模型和版本。
      </p>
      {!vision && selected && (
        <div className="matchList">
          <button type="button" disabled={busy || !course} onClick={inspect}>
            核对后续选文 · 最多 30 段
          </button>
          {matches.length > 0 && (
            <>
              <ol start={index + 1}>
                {matches.map((kind, i) => (
                  <li key={i}>
                    {parts[index + i]?.name} ·{" "}
                    {
                      {
                        own: "个人缓存",
                        shared: "社区可复用",
                        duplicate: "本批重复",
                        new: "暂无匹配",
                      }[kind]
                    }
                  </li>
                ))}
              </ol>
              <button
                type="button"
                disabled={
                  busy ||
                  !remaining ||
                  !matches.some((v) => ["own", "shared"].includes(v))
                }
                onClick={() => generate(true, true)}
              >
                只加入匹配章节 · 跳过重复
              </button>
            </>
          )}
        </div>
      )}
      <div className="cmActions">
        <button
          type="button"
          disabled={busy || !course || !selected || !remaining}
          onClick={() => generate(false, true)}
        >
          查找并复用 · 不调用模型
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            !course ||
            !selected ||
            !model ||
            (cloud && (!secret || !confirmed)) ||
            !remaining
          }
          onClick={() => generate(false)}
        >
          生成当前章节
        </button>
        {!cloud && !vision && parts.length - index > 1 && (
          <button
            type="button"
            disabled={busy || !course || !model || !remaining}
            onClick={() => generate(true)}
          >
            本机批量整理后续 {Math.min(remaining, parts.length - index)}{" "}
            段（含当前）
          </button>
        )}
        {busy && (
          <button
            type="button"
            onClick={() => {
              cancel.current = true;
              notify("正在结束当前生成…");
            }}
          >
            停止添加
          </button>
        )}
      </div>
      <p role="status">{status}</p>
    </details>
  );
}
export function PackMaker({
  hub,
  id,
  mode,
}: {
  hub: Hub;
  id?: string;
  mode: string;
}) {
  const existing = hub.packs.find((p) => p.id === id);
  const editing = mode === "pack-edit" ? existing : undefined;
  const from = mode === "pack-copy" ? existing : undefined;
  const builtin = courses.find((c) => c.id === id);
  const [course, setCourse] = useState(
    existing?.course ?? (builtin || id?.startsWith("external-") ? id! : ""),
  );
  const [draft, set] = useState<Material>(
    () =>
      editing?.draft ??
      (mode === "pack-template" && builtin ? samplePack(builtin) : undefined) ??
      (from?.content
        ? { ...from.content, checked: false }
        : {
            title: "",
            summary: "",
            chapters: [{ ...blank }],
            ai: false,
            checked: false,
          }),
  );
  const [selected, pick] = useState(0);
  const [generated, markGenerated] = useState(draft.ai);
  const [revision] = useState(editing?.revision);
  const [sourceVersion] = useState(from?.version);
  const [skip, exclude] = useState<number[]>(editing?.selection?.skip ?? []);
  const [hidden, hide] = useState<Group[]>(
    groupList.filter((k) => editing?.selection?.hidden.includes(k)),
  );
  const [preview, show] = useState(false);
  const [accepted, accept] = useState<{ name: string; at: number }[]>([]);
  const pending = Object.entries(editing?.suggestions || {}).filter(
    ([, f]) => !f.accepted,
  );
  const [allowReuse, shareAnalysis] = useState(false);
  const [confirmed, confirm] = useState(false);
  const [error, warn] = useState("");
  const part = draft.chapters[selected];
  const [timeInput, setTimeInput] = useState<string>();
  const timeError =
    !!timeInput?.trim() && parseTimecode(timeInput) === undefined;
  const [generating, lock] = useState(false);
  const materials =
    id === "work"
      ? getMaterial()
      : (courses
          .find((c) => c.id === course)
          ?.lessons.map(([name, ...words], lesson) => ({
            name,
            text: [name, ...words].join("\n"),
            lesson,
          })) ?? []);
  const publicContent = {
    ...draft,
    chapters: draft.chapters
      .filter((_, i) => !skip.includes(i))
      .map((c) => {
        const copy = { ...c };
        for (const g of hidden) for (const field of groups[g]) copy[field] = "";
        return copy;
      }),
  };
  function patch(change: Partial<Material>) {
    set({ ...draft, checked: false, ...change });
    confirm(false);
  }
  function update(change: Partial<Chapter>) {
    patch({
      chapters: draft.chapters.map((c, i) =>
        i === selected ? { ...c, ...change } : c,
      ),
    });
  }
  function add(part: Chapter, ai = false) {
    if (ai) markGenerated(true);
    set((old) => {
      const replace =
        (ai || !!part.note) &&
        old.chapters.length === 1 &&
        Object.values(old.chapters[0]).every((v) => v === "" || v == null);
      const chapters = replace ? [part] : [...old.chapters, part];
      return {
        ...old,
        ai: old.ai || ai,
        checked: false,
        chapters: chapters.slice(0, 30),
        title: old.title || (ai ? part.name.slice(0, 80) + " · 学习笔记" : ""),
        summary: old.summary || (ai ? part.note.slice(0, 500) : ""),
      };
    });
    confirm(false);
  }
  function valid(m: Material) {
    if (!course || !m.summary.trim() || !m.title.trim())
      return "请选择关联课程，填写标题和总结。";
    if (!m.chapters.length) return "至少选择一章。";
    for (const [i, c] of m.chapters.entries()) {
      if (!c.name.trim() || !groupList.some((k) => c[k].trim()))
        return "第 " + (i + 1) + " 章缺少标题或可分享的内容。";
      if (
        !!c.card.trim() !== !!c.answer.trim() ||
        !!c.quiz.trim() !== !!c.solution.trim()
      )
        return "第 " + (i + 1) + " 章的问题与答案需要成对填写。";
    }
    return "";
  }
  async function save(publish: boolean) {
    if (publish && draft.ai && publicContent.chapters.some(weakPrompt)) {
      warn("AI 生成的题干疑似不完整，请修改问题或取消公开对应内容。");
      return;
    }
    const msg = valid(draft) || (publish && valid(publicContent));
    if (msg) {
      warn(msg);
      return;
    }
    const r = await hub.change("save", {
      id: editing?.id,
      revision,
      course,
      draft,
      publish,
      confirmed,
      selection: { skip, hidden },
      accept: publish ? accepted : [],
      allowReuse: publish && allowReuse,
      copyOf: from?.id,
      sourceVersion,
    });
    if (r) location.replace(publish ? "#pack/" + r.id : "#packs/mine");
  }
  if (!hub.user) return <Login />;
  if (
    (mode === "pack-edit" && !editing?.own) ||
    (mode === "pack-copy" && !from?.live)
  )
    return <p>学习包不可用。</p>;
  const matches = hub.packs.filter(
    (p) => p.live && p.course === course && p.id !== editing?.id,
  );
  return (
    <div className="cm cmMaker">
      <a href="#packs/mine">← 我的学习包</a>
      <h1>
        {editing ? "修订学习包" : from ? "用学习包创建副本" : "制作学习包"}
      </h1>
      <p>保存的草稿仅自己可见。发布前可单独选择要公开的章节和内容。</p>
      <AnalysisUsage hub={hub} />
      {!!pending.length && (
        <details className="cmPanel authorInbox" open>
          <summary>读者建议 · {pending.length}</summary>
          <p>
            根据建议改好内容后勾选采纳。署名只在本次公开发布时生效，建议原文不会出现在读者预览中。
          </p>
          {pending.map(([name, f]) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={accepted.some((a) => a.name === name && a.at === f.at)}
                onChange={(e) => {
                  const next = accepted.filter((a) => a.name !== name);
                  if (e.target.checked) next.push({ name, at: f.at });
                  accept(next);
                  confirm(false);
                }}
              />
              <span>
                采纳 {name} 的{f.kind || "纠错"} · v{f.version} ·{" "}
                {f.signed ? "允许署名" : "匿名致谢"}
                <br />
                {f.text}
              </span>
            </label>
          ))}
        </details>
      )}
      {from && (
        <p>
          副本会保留原作者 {from.owner}{" "}
          的署名。再次公开前，请确认获得了分享许可。
        </p>
      )}
      <div className="cmPanel">
        <label>
          关联原课程
          <select
            disabled={
              !!editing ||
              !!from ||
              generating ||
              draft.chapters.some((c) => !!c.analysisId)
            }
            value={course}
            onChange={(e) => {
              setCourse(e.target.value);
              setTimeInput(undefined);
              patch({
                chapters: draft.chapters.map((c) => ({
                  ...c,
                  lesson: undefined,
                  second: e.target.value.startsWith("external-")
                    ? c.second
                    : undefined,
                })),
              });
            }}
          >
            <option value="">请选择站内短课或免费社区课程</option>
            {hub.sources.map((c) => (
              <option key={c.id} value={c.id}>
                {c.url ? "社区 · " : "短课 · "}
                {c.title}
              </option>
            ))}
          </select>
        </label>
        {!editing && !from && draft.chapters.some((c) => !!c.analysisId) && (
          <small>
            已关联分析记录。更换课程请新建学习包，避免把不同课程的内容混在一起。
          </small>
        )}
        {!course && (
          <p>
            外部课程需先在<a href="#recommendations">社区推荐</a>
            中登记免费来源。
          </p>
        )}
        {!!matches.length && (
          <p>
            这门课已有 {matches.length} 份公开学习包，
            <a href={"#packs/" + course} target="_blank" rel="noreferrer">
              先查看已有内容
            </a>
          </p>
        )}
        {id === "work" && !materials.length && (
          <p>材料仅在本次页面保留，请从本地工作台重新选择片段。</p>
        )}
        {!preview && (
          <Generator
            hub={hub}
            course={course}
            initial={materials}
            remaining={
              timeError
                ? 0
                : 30 -
                  draft.chapters.length +
                  Number(
                    draft.chapters.length === 1 &&
                      Object.values(part).every((v) => v === "" || v == null),
                  )
            }
            add={(p, ai) => {
              const empty =
                draft.chapters.length === 1 &&
                Object.values(part).every((v) => v === "" || v == null);
              add(
                {
                  ...p,
                  second:
                    !course || course.startsWith("external-")
                      ? p.second
                      : undefined,
                },
                ai,
              );
              if (!ai && !empty) pick(draft.chapters.length);
              setTimeInput(undefined);
            }}
            onBusy={lock}
          />
        )}
        <label>
          学习包标题
          <input
            value={draft.title}
            maxLength={90}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          课程总结
          <textarea
            rows={3}
            value={draft.summary}
            maxLength={1500}
            onChange={(e) => patch({ summary: e.target.value })}
          />
        </label>
      </div>
      {!preview ? (
        <div className="cmPanel">
          <div className="cmActions">
            {draft.chapters.map((c, i) => (
              <button
                disabled={timeError}
                key={i}
                aria-pressed={i === selected}
                onClick={() => {
                  pick(i);
                  setTimeInput(undefined);
                }}
              >
                第 {i + 1} 章
              </button>
            ))}
            <button
              disabled={timeError || draft.chapters.length >= 30 || generating}
              onClick={() => {
                const n = draft.chapters.length;
                add({ ...blank });
                pick(n);
                setTimeInput(undefined);
              }}
            >
              ＋ 添加章节
            </button>
            {draft.chapters.length > 1 && (
              <button
                onClick={() => {
                  patch({
                    chapters: draft.chapters.filter((_, i) => i !== selected),
                  });
                  pick(0);
                  exclude(
                    skip
                      .filter((i) => i !== selected)
                      .map((i) => (i > selected ? i - 1 : i)),
                  );
                  setTimeInput(undefined);
                }}
              >
                删除本章
              </button>
            )}
          </div>
          <label>
            章节标题
            <input
              maxLength={100}
              value={part.name}
              onChange={(e) => update({ name: e.target.value })}
            />
          </label>
          {course.startsWith("external-") ? (
            <label>
              视频时间点（分:秒 或 时:分:秒）
              <input
                value={
                  timeInput ??
                  (part.second == null ? "" : formatTimecode(part.second))
                }
                placeholder="03:20"
                onChange={(e) => {
                  const second = parseTimecode(e.target.value);
                  setTimeInput(e.target.value);
                  update({ second });
                }}
              />
            </label>
          ) : (
            <label>
              对应小节
              <select
                value={part.lesson ?? ""}
                onChange={(e) =>
                  update({
                    lesson: e.target.value === "" ? undefined : +e.target.value,
                  })
                }
              >
                <option value="">整门课</option>
                {courses
                  .find((c) => c.id === course)
                  ?.lessons.map(([name], i) => (
                    <option key={i} value={i}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {timeError && <p role="alert">请使用 03:20 这样的时间格式。</p>}
          <div className="cmFields">
            {(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
              <label key={k}>
                {fields[k]}
                <textarea
                  rows={k === "note" ? 4 : 2}
                  maxLength={k === "note" ? 2200 : 1200}
                  value={part[k]}
                  onChange={(e) => update({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </div>
      ) : (
        <div className="cmPanel">
          <h2>选择公开范围</h2>
          <p>
            标题、总结、署名、关联课程和所选 AI
            章节的模型与模板版本会公开。历史发布版本可供读者查阅，撤回后对读者隐藏。
          </p>
          <div className="cmActions">
            {draft.chapters.map((c, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={!skip.includes(i)}
                  onChange={() => {
                    confirm(false);
                    exclude(
                      skip.includes(i)
                        ? skip.filter((v) => v !== i)
                        : [...skip, i],
                    );
                  }}
                />
                {i + 1}. {c.name}
              </label>
            ))}
          </div>
          <div className="cmActions">
            {groupList.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(k)}
                  onChange={() => {
                    confirm(false);
                    hide(
                      hidden.includes(k)
                        ? hidden.filter((v) => v !== k)
                        : [...hidden, k],
                    );
                  }}
                />
                {fields[k].split(" ·")[0]}
              </label>
            ))}
          </div>
          <SimilarNotice content={publicContent} peers={matches} />
          <h2>读者预览</h2>
          {accepted.map((a) => {
            const f = editing?.suggestions?.[a.name];
            return (
              f &&
              a.at === f.at && (
                <small key={a.name}>
                  致谢 · {f.signed ? a.name : "匿名学习者"} · {f.kind || "纠错"}
                </small>
              )
            );
          })}
          {draft.chapters.some((c) => c.analysisId && !c.credit) && (
            <label>
              <input
                type="checkbox"
                checked={allowReuse}
                onChange={(e) => {
                  shareAnalysis(e.target.checked);
                  confirm(false);
                }}
              />
              允许他人按相同材料匹配并复用本次公开的 AI
              章节，保留署名。仅共享预览内容，撤回后停止新匹配。
            </label>
          )}
          <PackPreview
            content={publicContent}
            source={hub.sources.find((c) => c.id === course)}
          />
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => confirm(e.target.checked)}
            />
            我已核对预览，确认可分享且不含私人信息
          </label>
        </div>
      )}
      <div className="cmPanel">
        <label>
          <input
            type="checkbox"
            disabled={generated}
            checked={draft.ai}
            onChange={(e) => patch({ ai: e.target.checked })}
          />
          包含 AI 辅助内容
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.checked}
            onChange={(e) => patch({ checked: e.target.checked })}
          />
          我已逐项人工校对
        </label>
        <div className="cmActions">
          <button
            disabled={timeError || hub.busy || generating}
            onClick={() => save(false)}
          >
            保存私密草稿
          </button>
          <button
            disabled={timeError || generating}
            onClick={() => {
              const msg = preview ? "" : valid(draft);
              warn(msg);
              if (!msg) {
                show(!preview);
                confirm(false);
              }
            }}
          >
            {preview ? "返回编辑" : "选择内容并预览"}
          </button>
          {preview && (
            <button
              className="primary"
              disabled={!confirmed || hub.busy || !!editing?.blocked}
              onClick={() => save(true)}
            >
              确认发布
            </button>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
export function Login() {
  return (
    <div className="cm cmPanel">
      <h2>登录后继续</h2>
      <p>制作学习包、同步学习计划和收藏需要登录。</p>
      <button className="primary" onClick={promptLogin}>
        打开账号面板
      </button>
    </div>
  );
}
