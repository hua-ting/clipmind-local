import { anchorLabel, type CourseAnchor } from "./course-anchor";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, ThumbsUp } from "lucide-react";
import { community } from "./community-api";
import { courses } from "./courses";

type Contribution = CourseAnchor & {
  id: string;
  course: string;
  chapter: number;
  summary: string;
  helpfulCount: number;
  recommendationId?: string;
  recommendationTitle?: string;
};

export function Contributor({
  username,
  personal = false,
}: {
  username: string;
  personal?: boolean;
}) {
  const [notes, setNotes] = useState<Contribution[]>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    community<Contribution[]>("contributors/" + encodeURIComponent(username))
      .then((items) => {
        if (active) setNotes(items);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [username]);

  return (
    <div className="coursePage contributorPage">
      <a className="backLearn" href="#discover">
        <ArrowLeft />
        发现课程
      </a>
      <header className="contributorHeader">
        <h1>{personal ? "我的笔记" : username}</h1>
        {notes && (
          <p>
            {notes.length} 份公开笔记 · 获得{" "}
            {notes.reduce((total, note) => total + note.helpfulCount, 0)}{" "}
            次「有帮助」
          </p>
        )}
      </header>
      {error && <p role="alert">无法读取贡献记录，请刷新后重试。</p>}
      {!error && !notes && <p role="status">正在读取公开笔记…</p>}
      {notes?.length === 0 && (
        <p>
          目前没有公开笔记。
          {personal && <a href="#discover">去课程里写第一篇 →</a>}
        </p>
      )}
      {notes?.map((note) => {
        const course = courses.find((item) => item.id === note.course);
        if (!course && !note.recommendationId) return null;
        const link = course
          ? "#course/" + course.id
          : "#recommendations/" + note.recommendationId;
        return (
          <article className="contributionCard" key={note.id}>
            <small>{course?.title ?? "社区推荐课程"}</small>
            <h2>
              {course?.lessons[note.chapter]?.[0] ?? note.recommendationTitle}
            </h2>
            {note.recommendationId && anchorLabel(note) && (
              <small>{anchorLabel(note)}</small>
            )}
            <p>{note.summary}</p>
            <div className="communityHeading">
              <span>
                <ThumbsUp aria-hidden="true" /> {note.helpfulCount}
              </span>
              <a href={link + "/note/" + note.id}>
                查看原笔记 <ChevronRight />
              </a>
            </div>
          </article>
        );
      })}
    </div>
  );
}
