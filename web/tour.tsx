import { LivingArt, Motion } from "./painting";
import { useState, useContext, useEffect } from "react";
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  RotateCw,
  ChevronRight,
} from "lucide-react";
import { learningRoutes } from "./learning-routes";
import { knowledgeCards } from "./knowledge-cards";
import { courses } from "./courses";
import { Cover, covers } from "./cover";
import { Dialog, Wordmark, scenes } from "./edition";
import type { Painting } from "./brush";

const examples = ["visual", "office", "english"].map((id) =>
  learningRoutes.find((r) => r.id === id)!,
);
const photoCards = knowledgeCards.filter((c) => c.id.startsWith("photo/"));

export function QuestionSample() {
  const [n, show] = useState(0);
  const card = photoCards[n];
  return (
    <div className="questionSample">
      <div role="group" aria-label="切换问答示例">
        {["光线", "构图", "背景"].map((label, i) => (
          <button key={label} aria-pressed={n === i} onClick={() => show(i)}>
            {label}
          </button>
        ))}
      </div>
      <div key={card.id} aria-live="polite">
        <h3>{card.question}</h3>
        <p>{card.answer}</p>
        <a href={"#course/" + card.id}>
          <BookOpen />
          手机摄影 · {card.lesson}
          <ArrowUpRight />
        </a>
      </div>
    </div>
  );
}

type TourProps = { scene: Painting["id"] };

function FlightTrail({ scene }: TourProps) {
  return (
    <svg className="flightTrail" viewBox="0 0 400 190" aria-hidden="true">
      <defs>
        <linearGradient id="thread" x2="0" y2="1">
          <stop stopColor="#cb853e" stopOpacity="0" />
          <stop offset=".7" stopColor="#cb853e" stopOpacity=".62" />
          <stop offset="1" stopColor="#cb853e" stopOpacity=".25" />
        </linearGradient>
      </defs>
      <path
        id="flightPath"
        pathLength="1"
        fill="none"
        stroke="url(#thread)"
        strokeWidth="1.6"
        d="M352 0C366 86 191 140 188 80S307 124 54 151"
      />
      <g className="traveller">
        {scene === "summer" && (
          <g transform="rotate(-32)">
            <path
              fill="#c04a20"
              d="M0 1Q-17-25-30-21Q-29-7-16 1C-27 9-9 24 0 4Q9 21 16 11L15 8Q20 3 14 0Q27-12 26-25Q9-22 0 1"
            />
            <path
              fill="#fc912c"
              d="M-1 1-25-18-19-7-21-10-16-1-5 2-16 3-10 11ZM1 1 21-19 18-9 21-12 13-3 5 2 15 1 11 11Z"
            />
            <path
              stroke="#822c16"
              fill="none"
              d="M0 2Q-1-9-10-12M0 1Q0-9 7-14"
            />
            <path fill="#693022" d="M0-5Q5-2 0 13Q-4-4 0-5" />
          </g>
        )}
        {scene === "sea" && (
          <g transform="rotate(-9)">
            <path
              fill="#126098"
              d="M-32 0Q-13-17 15-3L32-11Q25-1 32 8L15 3Q-16 15-32 0"
            />
            <path fill="#62bfca" d="M-29 0Q-15-8 15 0Q-17 10-29 0" />
            <circle cx="-21" cy="-2" r="1.8" fill="#053367" />
            <path
              fill="#efa443"
              d="M-6-23Q3-31 18-23L27-27 25-23 27-19 18-22Q2-16-6-23"
            />
          </g>
        )}
        {scene === "sunset" && (
          <g transform="rotate(-14)">
            <path
              fill="#ae3820"
              d="M-29 3L-18 0Q-14-5-9-3Q-7-20 24-27Q7-19 4-4L28-10 13 0 25 8 3 4Q10 21 26 24Q-4 23-10 5Z"
            />
            <path fill="#ef8929" d="M-17 3L9-2-6 4Q5 18 15 20Q-6 16-10 4Z" />
          </g>
        )}
        {scene === "night" && (
          <g transform="rotate(9)">
            <path fill="#d86823" d="M-21-23Q0-30 21-23L14 21Q0 27-14 21Z" />
            <path fill="#ffbe44" d="M-17-20 11-24 7 20-11 19Z" />
            <path fill="#fff3ad" d="M0-9Q-11 4-6 18H5Q11 8 0-9" />
            <ellipse cx="0" cy="20" rx="14" ry="3" fill="#98401d" />
          </g>
        )}
      </g>
    </svg>
  );
}

function RouteSample({ scene }: TourProps) {
  const [selected, choose] = useState(examples[0]);
  return (
    <section id="tour" className="tourRoute">
      <FlightTrail scene={scene} />
      <div className="storyWidth">
        <div className="reveal">
          <div className="eyebrow">学习路线</div>
          <h2>
            想学一件事，
            <br className="narrowBreak" />
            从哪一步开始？
          </h2>
          <p>
            选一个小目标，跟着路线一门门学。每节都有例子和练习，下次回来，接着上次的进度继续。
          </p>
          <div className="routePicker" role="group" aria-label="选择学习目标">
            {examples.map((r) => (
              <button
                key={r.id}
                aria-pressed={r === selected}
                onClick={() => choose(r)}
              >
                {r.title}
              </button>
            ))}
          </div>
        </div>
        <ol className="lessonPrints" key={selected.id} aria-live="polite">
          {selected.steps.map(({ course, purpose }, i) => (
            <li key={course.id}>
              <a href={"#course/" + course.id}>
                <Cover id={course.id} />
                <div>
                  <span>0{i + 1}</span>
                  <strong>{course.title}</strong>
                </div>
                <p>{purpose}</p>
              </a>
            </li>
          ))}
        </ol>
        <a className="storyLink" href={"#routes/" + selected.id}>
          查看这条学习路线
          <ArrowRight />
        </a>
      </div>
    </section>
  );
}

function CardSample() {
  const [back, flip] = useState(false);
  const card = knowledgeCards.find((c) => c.id === "cut/0")!;
  return (
    <div className="paperStack">
      <button
        className="memorySample"
        onClick={() => flip(!back)}
        aria-pressed={back}
      >
        <span className="memoryFold">
          {[false, true].map((side) => (
            <span
              className="memoryPage"
              key={String(side)}
              aria-hidden={back !== side}
            >
              <span>
                <BookOpen />
                剪辑第一课　/　知识卡片
              </span>
              <strong>{side ? card.answer : card.question}</strong>
              <span>
                <RotateCw />
                {side ? "再看问题" : "翻开答案"}
              </span>
            </span>
          ))}
        </span>
      </button>
    </div>
  );
}

export function Tour({
  scene,
  ready,
}: TourProps & { ready: (ready: boolean) => void }) {
  useEffect(() => {
    ready(true);
  }, [ready]);
  const playing = useContext(Motion);
  return (
    <div className="tour">
      <RouteSample scene={scene} />
      <section className="paintedChapter deepDive">
        <LivingArt scene={scenes[1]} variant="chapterArt" />
        <div className="storyWidth">
          <div className="storyText">
            <div className="eyebrow">课程问答</div>
            <h2>
              找到答案，
              <br />
              也找到它的出处。
            </h2>
            <p>
              对着课程提问，点开出处就能读到对应小节。可以直接查原文，也可以请
              AI 帮你解释。
            </p>
            <QuestionSample />
            <a className="storyLink" href="#ask/photo">
              登录后体验课程问答
              <ArrowRight />
            </a>
          </div>
        </div>
      </section>
      <section className="sharedNotes">
        <div className="storyWidth">
          <div className="notePainting">
            <LivingArt variant="noteArt" scene={scenes[2]} />
            <CardSample />
          </div>
          <div className="storyText reveal">
            <div className="eyebrow">社区学习包</div>
            <h2>
              你整理的一页，
              <br />
              是别人学会的起点。
            </h2>
            <p>
              把一门好课的重点、卡片和练习整理成学习包，分享给更多人。别人公开的学习包，你也能直接免费读。
            </p>
            <p>
              翻开卡片，看看自己还记得多少。把想记牢的知识加入复习，下次再来考考自己。
            </p>
            <a className="storyLink" href="#packs">
              探索共享学习包
              <ArrowRight />
            </a>
          </div>
        </div>
      </section>
      <section className="paintedChapter nightfall">
        <LivingArt scene={scenes[3]} variant="chapterArt" />
        <div className="storyWidth">
          <div className="storyText">
            <h2>
              有空的时候，
              <br />
              就学一点喜欢的。
            </h2>
            <p>不用注册，从今天的第一节免费短课开始。</p>
            <div className="welcomeActions">
              <a href="#discover">
                免费开始学习
                <ArrowRight />
              </a>
            </div>
          </div>
        </div>
        <footer className="storyWidth">
          <Wordmark />
          <a href="#routes">学习路线</a>
          <a href="#packs">学习包</a>
          <a href="#review">知识卡片</a>
          <button
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: !playing ? "instant" : "smooth",
              })
            }
          >
            回到顶部
            <ArrowUp />
          </button>
        </footer>
      </section>
    </div>
  );
}

export function SampleLesson({ close }: { close: () => void }) {
  const course = courses.find((c) => c.id === "photo") ?? courses[0];
  const [title, idea, , task] = course.lessons[0];
  return (
    <Dialog title="试读一节" close={close} variant="sampleLesson">
      <img className="dialogArt" src={covers[course.id]} alt="" />
      <div className="dialogContent">
        <small>{course.title}　/　第 1 节</small>
        <h2>{title}</h2>
        <p>{idea}</p>
        <div className="sampleTask">
          <strong>动手试试</strong>
          {task}
        </div>
        <a className="primary" href={"#course/" + course.id}>
          查看完整课程
          <ChevronRight />
        </a>
      </div>
    </Dialog>
  );
}
