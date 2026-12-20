import { useState } from "react";
import { ArrowRight, BookOpen, Check, Send } from "lucide-react";
import { type Course, courses } from "./courses";
import { type Hub, dayKey } from "./hub";
import { Poster, Trail } from "./mentor";
import { Cover } from "./cover";

export function ChapterHeading({
  course: c,
  index,
  done,
  passed,
  open,
}: {
  course: Course;
  index: number;
  done: number[];
  passed?: boolean;
  open: (i: number) => void;
}) {
  const chapters = [...c.lessons.map((l) => l[0]), "课后自测"];
  return (
    <div className="chapterHeading">
      <Cover id={c.id} />
      <div>
        <small>
          <BookOpen /> {c.category}　/　
          {index < c.lessons.length ? "第 " + (index + 1) + " 节" : "自测"}
        </small>
        <h1>{chapters[index]}</h1>
      </div>
      <nav aria-label="章节导航">
        {chapters.map((name, i) => (
          <button
            key={i}
            title={name}
            aria-label={name}
            onClick={() => open(i)}
            aria-current={index === i ? "step" : undefined}
            data-done={i === c.lessons.length ? !!passed : done.includes(i)}
          >
            <span />
          </button>
        ))}
      </nav>
    </div>
  );
}

export type Stop = {
  title: string;
  percent: number;
  available: boolean;
  action: () => void;
};
export function LearningMap({ items }: { items: Stop[] }) {
  const current = items.findIndex((i) => i.available && i.percent < 100);
  return (
    <section className="itinerary">
      <div>
        <h2>路线地图</h2>
        <span>
          {current < 0
            ? "暂无待学课程"
            : "下一站 · 第 " + (current + 1) + " 门"}
        </span>
      </div>
      <div className="cmMap" aria-label="学习路线图">
        {items.map((item, i) => {
          const done = item.available && item.percent === 100,
            here = i === current;
          return (
            <button
              type="button"
              key={i}
              className={done ? "done" : ""}
              aria-current={here ? "step" : undefined}
              disabled={!item.available}
              onClick={item.action}
            >
              {i + 1 < items.length && (
                <svg
                  className="trail"
                  viewBox="0 0 200 60"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d={
                      i % 2
                        ? "M0 54 C92 56 108 6 200 6"
                        : "M0 6 C92 4 108 54 200 54"
                    }
                    strokeDasharray={done ? undefined : "5 5"}
                  />
                </svg>
              )}
              <span>{done ? <Check /> : here ? <Send /> : i + 1}</span>
              <strong>{item.title}</strong>
              <small>
                {!item.available
                  ? "暂不可用"
                  : done
                    ? "已完成"
                    : item.percent
                      ? "已学 " + item.percent + "%"
                      : here
                        ? "从这里开始"
                        : "待学习"}
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function Journal({
  hub,
  progress,
  externalDone,
}: {
  hub: Hub;
  progress: (c: Course) => number;
  externalDone: ReadonlySet<string>;
}) {
  const days = hub.me.days || {};
  const dates = Array.from({ length: 28 }, (_, i) => {
    const now = new Date();
    now.setDate(now.getDate() - 27 + i);
    return dayKey(now);
  });
  const [chosen, select] = useState(dates[27]);
  const row = days[chosen];
  const counts = dates.map(
    (d) =>
      Object.keys(days[d]?.lessons || {}).length +
      (days[d]?.quizzes || 0) +
      (days[d]?.reviews || 0),
  );
  const completed =
    courses.filter((c) => progress(c) === 100).length + externalDone.size;
  const reviews = Object.values(days).reduce((a, d) => a + (d.reviews || 0), 0);
  return (
    <div className="journal">
      <div className="cmHero">
        <div>
          <small>学习手记　/　{hub.user}</small>
          <h1>学习成果</h1>
          <p>
            学完 {completed} 门课程　·　复习 {reviews} 次　·　创作{" "}
            {Object.keys(hub.me.works || {}).length} 件作品
          </p>
          <Poster
            days={dates.filter((d) => days[d]).length}
            completed={completed}
            reviews={reviews}
          />
          <a className="primary" href={"#contributor/" + hub.user}>
            查看公开主页 <ArrowRight />
          </a>
        </div>
      </div>
      <div className="journalGrid">
        <section className="cmPanel">
          <h2>最近四周</h2>
          <small>
            学习 {dates.filter((d) => days[d]).length} 天 ·
            颜色越深，完成的小节、自测和复习越多
          </small>
          <div className="dayTiles">
            {dates.map((d, i) => (
              <button
                type="button"
                key={d}
                aria-pressed={d === chosen}
                aria-label={d + "，" + counts[i] + " 次学习活动"}
                data-level={
                  !days[d] ? 0 : Math.min(3, Math.ceil(counts[i] / 2) || 1)
                }
                onClick={() => select(d)}
              >
                {+d.slice(-2)}
              </button>
            ))}
          </div>
          <p role="status">
            {chosen}
            {" · "}
            {row
              ? Object.keys(row.lessons || {}).length +
                " 节 · 自测 " +
                (row.quizzes || 0) +
                " 次 · 复习 " +
                (row.reviews || 0) +
                " 次"
              : "暂无学习记录"}
          </p>
          <Trail hub={hub} row={row} />
        </section>
        <section className="cmPanel">
          <h2>短课进度</h2>
          <small>选择课程，继续学习或回顾内容</small>
          {courses.map((c) => (
            <a key={c.id} href={"#garden/" + c.id} className="journalLine">
              <span>{c.title.split("：")[0]}</span>
              <progress max={100} value={progress(c)} aria-label={c.title} />
              <b>{progress(c)}%</b>
            </a>
          ))}
        </section>
      </div>
    </div>
  );
}
