import { useMemo, useState, type FormEvent } from "react";
import { BookOpen, ArrowRight, Search } from "lucide-react";
import { Dialog } from "./edition";
import { StudyAssistant } from "./assistant";
import type { Course } from "./courses";
import { type Hub, promptLogin } from "./hub";
import { knowledgeCards, type ReviewDeck } from "./knowledge-cards";
import { currentMistakes, dueCards } from "./learning-center";
import { practiceMap } from "./practice-map";
import { lookup, passages, defaultAnswer, rememberAnswer } from "./wing-guide";
import "./wing.css";

export function Plane({ happy = false }: { happy?: boolean }) {
  return (
    <svg className="wingArt" viewBox="0 0 76 68" fill="none" aria-hidden="true">
      <path d="M28 44Q17 57 4 52Q13 60 25 52L34 46" fill="#e86138" />
      <path d="M31 43Q19 54 15 65L38 48" fill="#dd8a31" />
      <g stroke="#195549" strokeWidth="2.4" strokeLinejoin="round">
        <path d="M4 23L70 8L35 60L27 40Z" fill="#fff7d8" />
        <path d="M70 8L27 40L35 60L38 40" fill="#98cead" />
        <path d="M70 8L35 43L59 54Z" fill="#ffe597" />
        <path d="M35 43L35 60L44 47" fill="#47977c" />
      </g>
      <g
        transform="rotate(-14 31 30)"
        stroke="#123e33"
        strokeWidth="3.5"
        strokeLinecap="round"
      >
        {happy ? (
          <path d="M16 26q2-5 5 0M29 26q2-5 5 0" />
        ) : (
          <path className="wingEyes" d="M19 24v2M32 24v2" />
        )}
        <path d="M23 29q3 3 5 0" strokeWidth="1.8" />
      </g>
      <path
        d="M56 18L64 14"
        stroke="#fffefa"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function AnswerSettings() {
  const [value, set] = useState(defaultAnswer);
  const [message, tell] = useState("");
  return (
    <div className="cmPanel">
      <div>
        <h2>小翼 · 问答偏好</h2>
        <p>仅保存在此浏览器。使用外部服务时需单独确认。</p>
      </div>
      <label>
        默认回答方式{" "}
        <select
          aria-label="默认回答方式"
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            if (rememberAnswer(v)) {
              set(v);
              tell("已保存，下次打开问答时生效。");
            } else tell("浏览器无法保存偏好。");
          }}
        >
          <option value="extract">课程原文 · 免费</option>
          <option value="ollama">本机模型 · Ollama</option>
        </select>
      </label>
      {message && <span role="status">{message}</span>}
    </div>
  );
}
type Context = {
  hub: Hub;
  course?: Course;
  lesson?: number;
  offline: boolean;
  deck: ReviewDeck;
  resume?: Course;
  resumeAt?: number;
  last?: number;
  choice: number;
  page: string;
  exitFocus: () => void;
};
export function Wing({
  ctx,
  inline = false,
}: {
  ctx: Context;
  inline?: boolean;
}) {
  const [mode, open] = useState<"guide" | "ask">();
  const { course, hub, lesson, offline, exitFocus } = ctx;
  const headline =
    course?.lessons[lesson ?? -1]?.[0] || course?.title || "今天想学点什么？";
  const close = () => open(undefined);
  function login() {
    close();
    exitFocus();
    requestAnimationFrame(promptLogin);
  }
  return (
    <>
      <button
        className={inline ? "askHere" : "wingButton"}
        aria-haspopup="dialog"
        title="小翼 · 学习助手"
        aria-label={inline ? "随课问答" : "小翼学习助手"}
        onClick={() => open(inline ? "ask" : "guide")}
      >
        <Plane />
        <span>{inline ? "随课问答" : "小翼"}</span>
        {inline && <ArrowRight />}
      </button>
      {mode && (
        <Dialog
          variant="studyDrawer wingDrawer"
          title="小翼学习助手"
          close={close}
        >
          <div className="drawerTitle wingTitle">
            <Plane happy={mode === "guide"} />
            <div>
              <small>小翼　/　学习助手</small>
              <h2>{headline}</h2>
            </div>
          </div>
          <div className="wingModes">
            <button
              aria-pressed={mode === "guide"}
              onClick={() => open("guide")}
            >
              学习建议
            </button>
            <button aria-pressed={mode === "ask"} onClick={() => open("ask")}>
              查资料与提问
            </button>
          </div>
          {mode === "guide" ? (
            <Guidance ctx={ctx} close={close} ask={() => open("ask")} />
          ) : !offline && hub.user ? (
            <StudyAssistant hub={hub} initial={course?.id || "all"} />
          ) : (
            <QuickSearch ctx={ctx} close={close} login={login} />
          )}
        </Dialog>
      )}
    </>
  );
}
function Guidance({
  ctx,
  close,
  ask,
}: {
  ctx: Context;
  close: () => void;
  ask: () => void;
}) {
  const { course, lesson, offline, hub, deck, resume, last, choice, page } =
    ctx;
  const part = course?.lessons[lesson ?? -1];
  const task = course && practiceMap[course.id]?.[lesson ?? -1];
  const card = knowledgeCards.find((c) => c.id === course?.id + "/" + lesson);
  const review = dueCards(hub, deck);
  const errors = currentMistakes(hub);
  const away =
    last && Date.now() - last >= 3 * 86400000
      ? Math.floor((Date.now() - last) / 86400000)
      : 0;
  const next = resume && "#course/" + resume.id + "/" + (ctx.resumeAt ?? 0);
  const guidance: Record<string, string> = {
    packs: "先看章节、来源和署名。喜欢这份资料时，加入学习就能逐章跟练。",
    "route-plaza": "收藏路线可以跟着作者更新。想自己调整顺序，就用作模板。",
    review: "试着先用自己的话回答问题，再翻开卡片。记不清的内容会更早回来。",
    garden:
      "选中一门课，就能看到学习进度和建议。点树上的小节，可以直接进去学习。",
    portfolio:
      "把这次练习保存成作品，默认只有你能看到。想和别人交流时再选择公开。",
    "pack-new":
      "先查有没有可复用的公开章节。你也能手写笔记或直接用选文创建，不需要配置模型。",
    works: "打开作品上的课程链接，你也能做同一份练习。",
  };
  return (
    <div
      className="wingAdvice"
      onClick={(e) => {
        if ((e.target as Element).closest("a")) close();
      }}
    >
      <section>
        <h3>
          {part
            ? "这一节，先抓住一点"
            : course
              ? course.title
              : away && resume
                ? "隔了 " + away + " 天，先回忆一下"
                : "你好，我是小翼"}
        </h3>
        <p>
          {part
            ? part[1]
            : course
              ? course.goal
              : guidance[page] ||
                (resume
                  ? "上次学到《" +
                    resume.title +
                    "》。先回忆一个要点，再接着上次的进度。"
                  : "选一个想学会的小目标。我可以陪你试一课、找出处，或者一起复习。")}
        </p>
        {task && (
          <details>
            <summary>这道练习怎么入手？</summary>
            <p>{task.hint}</p>
          </details>
        )}
        {card && (
          <details>
            <summary>回忆一下　{card.question}</summary>
            <p>{card.answer}</p>
          </details>
        )}
        {course && lesson === course.lessons.length && (
          <QuizGuide course={course} choice={choice} />
        )}
        {!course && !resume && (
          <a href="#starter">
            先试三张卡片 <ArrowRight />
          </a>
        )}
        {!offline &&
          course &&
          hub.packs.some((p) => p.live && p.course === course.id) && (
            <a href={"#packs/" + course.id}>看看大家整理的学习包 →</a>
          )}
      </section>
      <button className="primary wingAsk" onClick={ask}>
        <Search /> {course ? "在这门课里找答案" : "查课程原文"}
      </button>
      <section>
        <h3>接下来可以做什么</h3>
        {next && <a href={next}>继续学习 · {resume.title}</a>}
        {!!errors.length && (
          <a href={errors[0].url}>订正错题 · {errors[0].question}</a>
        )}
        {!!review.regular && (
          <a href="#review">复习到期卡片 · {review.regular} 张</a>
        )}
        {!!review.pack && (
          <a href="#practice">回顾问答与学习包 · {review.pack} 张</a>
        )}
        {course && !part && (
          <a href={"#course/" + course.id + "/0"}>从第一节开始练习</a>
        )}
        {!offline && <a href="#today">看看今日学习</a>}
        <a href="#guide">打开使用指南</a>
      </section>
    </div>
  );
}
export function QuizGuide({
  course,
  choice,
}: {
  course: Course;
  choice: number;
}) {
  const right = choice === course.quiz[2];
  const lines = course.lessons;
  const tip: Record<string, string> = {
    photo: "你想改变的是暗面的亮度。想想哪种做法能把窗光送到背光的一侧？",
    sheet: "先分清要判断的是哪列、要加起来的又是哪列。两列要一行行对应。",
    english: "店员在问你在哪里喝。留意和「这里」成对出现的那个选项。",
  };
  return (
    <div className="wingQuiz" data-correct={right}>
      <Plane happy={right} />
      <div>
        <strong>
          {right
            ? "小翼 · 本课回顾"
            : choice < 0
              ? "小翼 · 先自己想想"
              : "小翼 · 换个思路"}
        </strong>
        {right ? (
          <>
            <p>{course.quiz[3]}</p>
            <details>
              <summary>回看三个要点</summary>
              <ol>
                {lines.map(([name, text], i) => (
                  <li key={name}>
                    <a href={"#course/" + course.id + "/" + i}>{name}</a>
                    <p>{text}</p>
                  </li>
                ))}
              </ol>
            </details>
          </>
        ) : (
          <>
            <p>
              {tip[course.id] ||
                "试着排除只改变其他条件的选项，再对照本课目标想一想。"}
            </p>
            <details>
              <summary>查看推理提示</summary>
              <p>{course.quiz[3]}</p>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
export function QuickSearch({
  ctx,
  close,
  login,
}: {
  ctx: Pick<Context, "course" | "hub" | "offline">;
  close?: () => void;
  login: () => void;
}) {
  const [query, write] = useState("");
  const [submitted, show] = useState<string>();
  const { hub, course, offline } = ctx;
  const result = useMemo(
    () =>
      submitted
        ? lookup(submitted, passages(course, offline ? [] : hub.packs))
        : undefined,
    [submitted, course, offline, hub.packs],
  );
  function search(e: FormEvent) {
    e.preventDefault();
    if (query.trim()) show(query.trim());
  }
  return (
    <div className="wingAdvice">
      <section>
        <h3>免费查原文</h3>
        <p>
          {course ? "在当前课程里找相关段落。" : "在站内短课中查找相关段落。"}
          {offline ? "全程离线。" : "也会检索相关公开学习包。"}
          问题仅在浏览器里处理。
        </p>
        <form onSubmit={search}>
          <input
            aria-label="搜索学习资料"
            value={query}
            onChange={(e) => {
              write(e.target.value);
              show(undefined);
            }}
            maxLength={120}
            placeholder={course?.lessons[0][0] || "比如，如何用白纸补光？"}
          />
          <button disabled={!query.trim()} className="primary">
            查找原文
          </button>
        </form>
        {result && (
          <p role="status">
            {result.length
              ? "找到 " + result.length + " 处相关原文"
              : "暂时没找到，换一个更具体的关键词试试。"}
          </p>
        )}
        {result?.map((r, i) => (
          <a className="wingSource" href={r.href} key={i} onClick={close}>
            <BookOpen />
            {r.label}
            <p>{r.snippet}</p>
          </a>
        ))}
      </section>
      {!offline && (
        <section>
          <p>登录后可追问、保存复习卡片，或选择 AI 解答。</p>
          <button className="primary" onClick={login}>
            登录后提问
          </button>
        </section>
      )}
    </div>
  );
}
