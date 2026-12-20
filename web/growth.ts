import { dayKey, type Day } from "./hub";

type Days = Record<string, Day>;
export const studied = (d?: Day) =>
  !!(
    d?.seconds ||
    d?.quizzes ||
    d?.reviews ||
    Object.keys(d?.lessons ?? {}).length
  );

// Local calendar labels are consecutive even when clocks change.
export function milestones(days: Days, today = dayKey()) {
  const labels = Object.keys(days)
    .filter((k) => k <= today && studied(days[k]))
    .sort();
  let best = 0,
    streak = 0,
    last = -Infinity;
  for (const k of labels) {
    const time = Date.parse(k);
    streak = time - last === 86400000 ? streak + 1 : 1;
    best = Math.max(best, streak);
    last = time;
  }
  return {
    best,
    streak: Date.parse(today) - last <= 86400000 ? streak : 0,
    reviews: labels.reduce((s, k) => s + (days[k].reviews || 0), 0),
  };
}

export function reportFor(
  days: Days,
  date: Date,
  yearly: boolean,
  today = dayKey(),
) {
  const prefix = dayKey(date).slice(0, yearly ? 4 : 7);
  const buckets = Array<number>(
    yearly
      ? 12
      : new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate(),
  ).fill(0);
  let seconds = 0,
    reviews = 0,
    count = 0,
    quizzes = 0,
    misses = 0,
    lessons = 0;
  for (const [key, d] of Object.entries(days)) {
    if (!key.startsWith(prefix) || key > today || !studied(d)) continue;
    count++;
    buckets[Number(yearly ? key.slice(5, 7) : key.slice(8)) - 1]++;
    seconds += d.seconds || 0;
    reviews += d.reviews || 0;
    quizzes += d.quizzes || 0;
    misses += d.misses || 0;
    lessons += Object.keys(d.lessons || {}).length;
  }
  return { seconds, reviews, count, lessons, quizzes, misses, buckets };
}
export const durationText = (s: number) =>
  s < 60 ? s + " 秒" : Math.floor(s / 60) + " 分钟";
