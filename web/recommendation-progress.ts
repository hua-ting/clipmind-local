import { useEffect, useState } from "react";

const key = "clipmind.recommendation-progress.1";

function read(): Set<string> {
  const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
  return new Set(Array.isArray(value) ? value.filter(isRouteId) : []);
}

export function isRouteId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
  );
}

export function useRecommendationProgress() {
  const [done, setDone] = useState<Set<string>>(() => new Set());
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    function sync(event?: StorageEvent) {
      if (event && event.key !== null && event.key !== key) return;
      try {
        setDone(read());
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function setComplete(id: string, completed: boolean) {
    let next = new Set(done);
    try {
      if (!storageError) next = read();
    } catch {
      setStorageError(true);
    }
    if (completed) next.add(id);
    else next.delete(id);
    setDone(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  return { done, setComplete, storageError };
}
