import { useState, useEffect } from "react";
import { Moon, Sun } from "lucide-react";
const storageKey = "clipmind.reading.night";
function preference() {
  try {
    const v = localStorage.getItem(storageKey);
    if (v !== null) return v === "1";
  } catch {}
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function apply(night: boolean) {
  document.documentElement.dataset.reading = night ? "night" : "day";
}
apply(preference());
export function ReadingLight() {
  const [night, change] = useState(
    () => document.documentElement.dataset.reading === "night",
  );
  useEffect(() => {
    const sync = () =>
      change(document.documentElement.dataset.reading === "night");
    const reload = (event: StorageEvent) => {
      if (event.key === storageKey) {
        apply(preference());
        sync();
      }
    };
    window.addEventListener("reading-light", sync);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener("reading-light", sync);
      window.removeEventListener("storage", reload);
    };
  }, []);
  const label = night ? "切换到日间模式" : "切换到深色模式";
  return (
    <button
      className="readingLight"
      type="button"
      title={label}
      aria-label={label}
      onClick={() => {
        apply(!night);
        window.dispatchEvent(new Event("reading-light"));
        try {
          localStorage.setItem(storageKey, night ? "0" : "1");
        } catch {}
      }}
    >
      {night ? <Sun /> : <Moon />}
    </button>
  );
}
