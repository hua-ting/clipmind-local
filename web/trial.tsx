import { useState, useRef, useEffect } from "react";
import { ArrowRight, Download, RotateCcw } from "lucide-react";
import { courses } from "./courses";
import { covers } from "./cover";
import "./trial.css";

const lesson = courses.find((c) => c.id === "cut")!.lessons[2];
const prompts = [
  {
    q: "从窗边切到雨巷。想让人先听见雨，再看见雨，该怎么剪？",
    options: [
      "切到雨巷时才播放雨声",
      "画面还在窗边就放入雨声",
      "在雨巷画面结束时加入雨声",
    ],
    correct: 1,
  },
  {
    q: "还没看见站台，观众已经听到了进站广播。时间线上发生了什么？",
    options: [
      "广播比站台画面提前进入",
      "广播和站台画面同时开始",
      "广播晚于站台画面进入",
    ],
    correct: 0,
  },
];
const stages = ["体验说明", "试一题", "动手剪辑", "换个场景", "体验回信"];

export default function Trial() {
  const [session, reset] = useState(0);
  return <TrialPage key={session} reset={() => reset((n) => n + 1)} />;
}

function TrialPage({ reset }: { reset: () => void }) {
  const [step, go] = useState(0);
  const [first, setFirst] = useState(-1);
  const [last, setLast] = useState(-1);
  const [offset, choose] = useState<number | null>(null);
  const [rating, rate] = useState(0);
  const [question, ask] = useState("");
  const [note, write] = useState("");
  const [agree, consent] = useState(false);
  const [sent, done] = useState(false);
  const [id] = useState(() => crypto.randomUUID());
  const [order] = useState(() => (Math.random() < 0.5 ? 0 : 1));
  const [since, start] = useState(0);
  const [seconds, record] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const pre = prompts[order],
    post = prompts[1 - order];
  const quiz = step === 1 ? pre : post;
  useEffect(() => {
    if (step) heading.current?.focus();
  }, [step]);
  function exportFeedback() {
    if (!agree || !rating || step !== 4) return;
    const response = {
      version: 1,
      id,
      order,
      first,
      last,
      seconds,
      rating,
      question: question.trim(),
      note: note.trim(),
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(response, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "ClipMind-反馈-" + id.slice(0, 8) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    done(true);
  }
  return (
    <section className="postcard">
      <div className="trialHead">
        <img src={covers.cut} alt="" />
        <div>
          <span>剪辑体验课　·　{step + 1} / 5</span>
          <h1 tabIndex={-1} ref={heading}>
            {step === 0 ? "给画面配一段声音" : stages[step]}
          </h1>
          <progress value={step + 1} max={5} aria-label="试学进度" />
        </div>
      </div>
      <div className="trialBody">
        {step === 0 && (
          <>
            <h2>用两分钟，试试你的剪辑直觉</h2>
            <p>
              先做一道小题，调整两段画面之间的声音，再换一个故事试试。无需账号或剪辑软件，不改变正式学习进度。
            </p>
            <p>
              答题和反馈只留在本页。最后可以自己下载回信，检查后决定是否分享。离开或刷新页面会清空本次填写。
            </p>
            <button
              className="primary"
              onClick={() => {
                start(Date.now());
                go(1);
              }}
            >
              开始体验 <ArrowRight />
            </button>
          </>
        )}
        {(step === 1 || step === 3) && (
          <>
            <h2>{quiz.q}</h2>
            <div className="trialChoices">
              {quiz.options.map((option, i) => (
                <button
                  key={option}
                  onClick={() => {
                    if (step === 1) {
                      setFirst(i);
                      go(2);
                    } else {
                      setLast(i);
                      record(
                        Math.max(0, Math.round((Date.now() - since) / 1000)),
                      );
                      go(4);
                    }
                  }}
                >
                  <b>{String.fromCharCode(65 + i)}</b>
                  {option}
                </button>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h2>{lesson[0]}</h2>
            <p>{lesson[1]}</p>
            <p>{lesson[2]}</p>
            <div className="trialTrack" aria-hidden="true">
              <div>
                <span>窗边</span>
                <span>倒水特写</span>
              </div>
              <div>
                <b style={{ marginLeft: 50 + (offset ?? 0) * 24 + "%" }}>
                  倒水声
                </b>
              </div>
            </div>
            <h3>让观众先听见倒水声，应该把声音放在哪儿？</h3>
            <div className="cmActions">
              {["提前半秒", "同时开始", "延后半秒"].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={offset === i - 1}
                  onClick={() => choose(i - 1)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p role="status">
              {offset === null
                ? "上面是画面，下面是声音。试着移动声音的起点。"
                : offset < 0
                  ? "对了，声音先进入，带着观众走向下一镜。"
                  : offset === 0
                    ? "声画同时开始了。再把声音向左移一点。"
                    : "先看到水，再听见声音。试试让观众先听到。"}
            </p>
            <button
              className="primary"
              disabled={offset !== -1}
              onClick={() => go(3)}
            >
              换个场景试试 <ArrowRight />
            </button>
          </>
        )}
        {step === 4 && (
          <>
            <h2>
              {post.correct === last
                ? "听懂了，画面还没到，声音已经来了。"
                : "再听一次，留意哪段声音先来。"}
            </h2>
            <p>
              体验前{first === pre.correct ? "答对" : "答错"}，体验后
              {last === post.correct ? "答对" : "答错"}。本次用时 {seconds} 秒。
            </p>
            <p>
              第一题的做法是「{pre.options[pre.correct]}」。第二题是「
              {post.options[post.correct]}」。
            </p>
            <h3>这段练习容易理解吗？</h3>
            <div className="cmActions">
              {["有点难", "还算清楚", "很清楚"].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={rating === i + 1}
                  onClick={() => {
                    rate(i + 1);
                    consent(false);
                    done(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label>
              如果要在课程里搜索，你会怎么问？（选填）
              <textarea
                maxLength={240}
                value={question}
                onChange={(e) => {
                  ask(e.target.value);
                  consent(false);
                  done(false);
                }}
              />
            </label>
            <label>
              哪一步最值得改进？（选填）
              <textarea
                maxLength={400}
                value={note}
                onChange={(e) => {
                  write(e.target.value);
                  consent(false);
                  done(false);
                }}
              />
            </label>
            <p>
              文件包含随机编号、题目顺序、作答、用时、评价和以上文字。请勿填写个人信息。文件不会自动上传。
            </p>
            <label className="trialAccept">
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => consent(e.target.checked)}
              />
              我已检查内容，愿意导出反馈
            </label>
            <div className="cmActions">
              <button
                className="primary"
                disabled={!agree || !rating}
                onClick={exportFeedback}
              >
                <Download />
                下载反馈
              </button>
              <button onClick={reset}>
                <RotateCcw />
                清空并重来
              </button>
            </div>
            <p role="status">
              {sent
                ? "已请求下载。可自行检查文件后交给邀请人。"
                : !rating
                  ? "选一个评价即可准备反馈，也可以直接离开。"
                  : ""}
            </p>
            <a href="#course/cut/2">回到完整短课</a>
          </>
        )}
        <a className="trialBack" href="#guide">
          {step > 0 ? "退出并清空本页" : "返回使用指南"}
        </a>
      </div>
    </section>
  );
}
