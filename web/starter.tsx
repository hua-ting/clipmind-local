import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, RotateCcw } from "lucide-react";
import { courses, type Course } from "./courses";
import { knowledgeCards } from "./knowledge-cards";
import { Cover } from "./cover";
import type { Material } from "./hub";
import "./starter.css";

const samples = [
  "chart",
  "portrait",
  "directions",
  "type",
  "read",
  "packing",
].map((id) => courses.find((c) => c.id === id)!);
const more = [
  [
    "摄影入门",
    "Adobe · 繁体中文",
    "https://www.adobe.com/hk_zh/creativecloud/photography/basics.html",
  ],
  [
    "A1 听力练习",
    "British Council · 英文",
    "https://learnenglish.britishcouncil.org/free-resources/listening/a1",
  ],
  [
    "从头创建图表",
    "Microsoft · 简体中文",
    "https://support.microsoft.com/zh-cn/excel/get-started/create-a-chart-from-start-to-finish",
  ],
  [
    "制作演示文稿",
    "Microsoft · 简体中文",
    "https://support.microsoft.com/zh-cn/powerpoint/training/create-a-presentation-in-powerpoint",
  ],
  [
    "学习如何学习",
    "OpenLearn · 英文",
    "https://www.open.edu/openlearn/education-development/learning-how-learn",
  ],
  [
    "设计第一个网站",
    "MDN · 简体中文",
    "https://developer.mozilla.org/zh-CN/docs/Learn_web_development/Getting_started/Your_first_website/What_will_your_website_look_like",
  ],
];
export function samplePack(c: Course): Material {
  const [quiz, options, right, why] = c.quiz;
  return {
    title: (c.label ?? c.category) + "练习册 · " + c.title.split("：").pop(),
    summary: c.goal,
    checked: false,
    ai: false,
    chapters: c.lessons.map(([name, note, example, exercise], lesson) => {
      const card = knowledgeCards.find((k) => k.id === c.id + "/" + lesson)!;
      return {
        name,
        note: note + "\n" + example,
        lesson,
        exercise,
        card: card.question,
        answer: card.answer,
        resource: "",
        faq: "",
        quiz: lesson === 2 ? quiz : "",
        solution: lesson === 2 ? options[right] + "。" + why : "",
      };
    }),
  };
}
export function Starter({ id, offline }: { id: string; offline: boolean }) {
  const course = samples.find((c) => c.id === id) ?? samples[0];
  const pack = samplePack(course);
  const [step, choose] = useState(0),
    [open, flip] = useState(false),
    [attempt, answer] = useState(-1);
  const part = pack.chapters[step];
  const [question, options, right, why] = course.quiz;
  const passed = attempt === right;
  function move(i: number) {
    choose(i);
    flip(false);
    answer(-1);
  }
  return (
    <div className="cm sampler">
      <a href="#discover">← 发现课程</a>
      <h1>先试一小节</h1>
      <p>
        选一个感兴趣的话题，翻卡片，做一次小测。无需登录或配置模型。试学不计入进度，进入短课后开始记录。
      </p>
      <nav aria-label="按主题试学" className="cmActions">
        {samples.map((c) => (
          <a
            key={c.id}
            aria-current={c === course ? "page" : undefined}
            href={"#starter/" + c.id}
          >
            {c.category}
          </a>
        ))}
      </nav>
      <section className="sampleScene">
        <div className="sampleSide">
          <Cover id={course.id} />
          <div>
            <small>示范学习包　 /　 {course.category}</small>
            <h2>{pack.title}</h2>
            <p>{pack.summary}</p>
            {pack.chapters.map((p, i) => (
              <button
                key={p.name}
                aria-current={i === step ? "step" : undefined}
                onClick={() => move(i)}
              >
                0{i + 1}　{p.name}
              </button>
            ))}
            <button
              onClick={() => move(3)}
              aria-current={!part ? "step" : undefined}
            >
              04　试一题
            </button>
          </div>
        </div>
        <article className="cmPanel" aria-live="polite">
          {part ? (
            <>
              <small>
                0{step + 1}　/　{part.name}
              </small>
              <h2>{part.card}</h2>
              <button
                className="flipPractice"
                aria-expanded={open}
                onClick={() => flip(!open)}
              >
                {open ? (
                  <span>{part.note}</span>
                ) : (
                  <span>先试着回答，再翻开卡片</span>
                )}
                <RotateCcw size={18} />
              </button>
              <p>
                <b>动手练习　</b>
                {part.exercise}
              </p>
              <button className="primary" onClick={() => move(step + 1)}>
                {step === 2 ? "试一题" : "下一张"} <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <small>04　/　试一题</small>
              <h2>{question}</h2>
              {options.map((o, i) => (
                <button
                  className="sampleChoice"
                  key={o}
                  aria-pressed={attempt === i}
                  disabled={passed}
                  onClick={() => answer(i)}
                >
                  {o}
                  {passed && attempt === i && <Check size={17} />}
                </button>
              ))}
              {attempt >= 0 && (
                <p role="status">
                  {passed
                    ? "答对了。" + why
                    : "再试一次。可以回看前面的练习卡。"}
                </p>
              )}
              <button onClick={() => move(0)}>重新练习</button>
            </>
          )}
          <div className="cmActions">
            <a href={"#course/" + course.id}>进入完整短课 →</a>
            {!offline && (
              <a href={"#pack-template/" + course.id}>用此模板制作学习包</a>
            )}
          </div>
        </article>
      </section>
      {!offline && (
        <section>
          <h2>接着学 · 免费原站资源</h2>
          <p>原站课程与教程在新窗口打开，部分配套软件可能需要另行获取。</p>
          <div className="cmGrid">
            {more.map(([title, source, url]) => (
              <a
                className="cmTile"
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                <small>{source}</small>
                <h3>
                  {title} <ArrowUpRight size={16} />
                </h3>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
