import { courses, type Course } from "./courses";

// Plaza summaries include only available courses. Details also contain placeholders.
export type RouteCourse = {
  kind: "course" | "recommendation";
  id?: string;
  title?: string | null;
  available?: boolean;
};

export const courseFor = (step: RouteCourse) =>
  step.kind === "course"
    ? courses.find((course) => course.id === step.id)
    : undefined;

export const stepTitle = (step: RouteCourse) =>
  courseFor(step)?.title ?? step.title ?? "已下架的推荐课程";

export function routeProgress(
  progress: (course: Course) => number,
  completedRecommendations: ReadonlySet<string>,
) {
  function percent(step: RouteCourse) {
    const course = courseFor(step);
    if (course) return progress(course);
    return step.id && completedRecommendations.has(step.id) ? 100 : 0;
  }

  function summarize<T extends RouteCourse>(steps: T[]) {
    let total = 0;
    let finished = 0;
    let next: T | undefined;
    for (const step of steps) {
      if (step.available === false) continue;
      total++;
      if (percent(step) === 100) finished++;
      else if (!next) next = step;
    }
    return { total, finished, next };
  }

  return { percent, summarize };
}
