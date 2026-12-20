import type { ReviewRecord } from "./knowledge-cards";
import { useEffect, useRef, useState } from "react";
import { community, sessionChanged } from "./community-api";

export type CourseProgress = {
  done: number[];
  passed: boolean;
  current?: number;
  updated: number;
};
type Mark = { completed: boolean; updated: number };
type Bookmark = { saved: boolean; updated: number };
type CardReview = (({ active: true } & ReviewRecord) | { active: false }) & {
  updated: number;
};
export type LearningProgress = {
  courses: Record<string, CourseProgress>;
  recommendations: Record<string, Mark>;
  bookmarks: Record<string, Bookmark>;
  reviews: Record<string, CardReview>;
};
type Snapshot = LearningProgress & { username: string };

const empty: LearningProgress = {
  courses: {},
  recommendations: {},
  bookmarks: {},
  reviews: {},
};
const guest: Snapshot = { ...empty, username: "" };
const pendingPrefix = "clipmind.progress.pending.";

function mergeCourse(
  old: CourseProgress | undefined,
  next: CourseProgress,
): CourseProgress {
  if (!old) return next;
  return {
    done: [...new Set([...old.done, ...next.done])],
    passed: old.passed || next.passed,
    current:
      next.current !== undefined &&
      (old.current === undefined || old.updated <= next.updated)
        ? next.current
        : old.current,
    updated: Math.max(old.updated, next.updated),
  };
}

function latest<T extends { updated: number }>(
  base: Record<string, T>,
  patch: Record<string, T> = {},
) {
  const result = { ...base };
  for (const [id, value] of Object.entries(patch)) {
    if (!result[id] || result[id].updated <= value.updated) result[id] = value;
  }
  return result;
}

function merge(
  base: LearningProgress,
  patch: Partial<LearningProgress>,
): LearningProgress {
  const courses = { ...base.courses };
  for (const [id, value] of Object.entries(patch.courses ?? {})) {
    courses[id] = mergeCourse(courses[id], value);
  }
  return {
    courses,
    recommendations: latest(base.recommendations, patch.recommendations),
    bookmarks: latest(base.bookmarks, patch.bookmarks),
    reviews: latest(base.reviews, patch.reviews),
  };
}

const hasUpdates = (progress: Partial<LearningProgress>) =>
  Object.values(progress).some((entries) => Object.keys(entries).length > 0);

function unsent<T>(current: Record<string, T>, sent: Record<string, T>) {
  return Object.fromEntries(
    Object.entries(current).filter(
      ([id, value]) => JSON.stringify(value) !== JSON.stringify(sent[id]),
    ),
  );
}

function remaining(
  current: LearningProgress,
  sent: LearningProgress,
): LearningProgress {
  return {
    courses: unsent(current.courses, sent.courses),
    recommendations: unsent(current.recommendations, sent.recommendations),
    bookmarks: unsent(current.bookmarks, sent.bookmarks),
    reviews: unsent(current.reviews, sent.reviews),
  };
}
export function useAccountProgress(enabled: boolean) {
  const [snapshot, show] = useState(guest);
  const [status, setStatus] = useState<"idle" | "syncing" | "pending">("idle");
  const [loading, setLoading] = useState(enabled);
  const source = useRef(guest);
  const generation = useRef(0);
  const active = useRef<number | undefined>(undefined);
  const requested = useRef(false);
  const pendingMemory = useRef(new Map<string, LearningProgress>());
  const temporary = useRef(new Set<string>());

  function pending(username: string): LearningProgress {
    if (temporary.current.has(username))
      return pendingMemory.current.get(username) ?? empty;
    try {
      const value = JSON.parse(
        localStorage.getItem(pendingPrefix + username) ?? "null",
      ) as LearningProgress | null;
      return value?.courses && value?.recommendations
        ? { ...empty, ...value }
        : empty;
    } catch {
      return pendingMemory.current.get(username) ?? empty;
    }
  }

  function persist(username: string, changes: LearningProgress) {
    pendingMemory.current.set(username, changes);
    try {
      if (hasUpdates(changes))
        localStorage.setItem(pendingPrefix + username, JSON.stringify(changes));
      else localStorage.removeItem(pendingPrefix + username);
      temporary.current.delete(username);
    } catch {
      temporary.current.add(username);
    }
  }

  function display(current: Snapshot) {
    source.current = { ...empty, ...current };
    show({
      ...merge(
        source.current,
        current.username ? pending(current.username) : empty,
      ),
      username: current.username,
    });
  }

  async function sync() {
    if (!enabled) return;
    const token = generation.current;
    if (active.current === token) {
      requested.current = true;
      return;
    }
    active.current = token;
    let success = false;
    try {
      const current = await community<Snapshot>("progress");
      if (token !== generation.current) return;
      display(current);
      const changes = current.username ? pending(current.username) : empty;
      if (hasUpdates(changes)) {
        setStatus("syncing");
        const saved = await community<Snapshot>("progress", "POST", {
          username: current.username,
          ...changes,
        });
        if (token !== generation.current || saved.username !== current.username)
          return;
        persist(
          current.username,
          remaining(pending(current.username), changes),
        );
        display(saved);
      }
      success = true;
      setStatus("idle");
    } catch {
      if (token === generation.current) setStatus("pending");
    } finally {
      if (active.current === token && token === generation.current) {
        active.current = undefined;
        setLoading(false);
        const again = requested.current;
        requested.current = false;
        if (again && success) void sync();
      }
    }
  }

  useEffect(() => {
    if (!enabled) return;
    function onSession() {
      generation.current++;
      requested.current = false;
      display(guest);
      setLoading(true);
      void sync();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === sessionChanged) onSession();
    }
    const refresh = () => void sync();
    refresh();
    window.addEventListener(sessionChanged, onSession);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    const timer = window.setInterval(refresh, 30_000);
    return () => {
      generation.current++;
      window.removeEventListener(sessionChanged, onSession);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.clearInterval(timer);
    };
  }, [enabled]);

  function submit(changes: Partial<LearningProgress>) {
    const current = source.current;
    if (
      !current.username ||
      current.username !== snapshot.username ||
      !hasUpdates(changes)
    )
      return;
    persist(current.username, merge(pending(current.username), changes));
    display(current);
    void sync();
  }

  return {
    ...snapshot,
    status,
    loading,
    sync: () => void sync(),
    submit,
    setCourse(id: string, patch: Partial<CourseProgress>) {
      const previous = snapshot.courses[id];
      const change = {
        ...{ done: [], passed: false, updated: 0 },
        ...previous,
        ...patch,
      };
      submit({ courses: { [id]: change }, recommendations: {} });
    },
    setBookmark(id: string, saved: boolean) {
      const updated = Math.max(
        Date.now(),
        (snapshot.bookmarks[id]?.updated ?? 0) + 1,
      );
      submit({ bookmarks: { [id]: { saved, updated } } });
    },
    setReview(id: string, record?: ReviewRecord) {
      const updated = Math.max(
        Date.now(),
        (snapshot.reviews[id]?.updated ?? 0) + 1,
      );
      const entry: CardReview = record
        ? { ...record, active: true, updated }
        : { active: false, updated };
      submit({ reviews: { [id]: entry } });
    },
    setRecommendation(id: string, completed: boolean) {
      submit({
        courses: {},
        recommendations: { [id]: { completed, updated: Date.now() } },
      });
    },
  };
}
