import { useState } from "react";
import { Play, X } from "lucide-react";
import { time } from "./knowledge";

type Position = { id: string; t: number };
const key = "clipmind.playback.1";
function records(): Position[] {
  const value = JSON.parse(localStorage.getItem(key) || "[]");
  return value.filter(
    (p: Position) =>
      p && /^[a-f0-9]{64}$/.test(p.id) && Number.isFinite(p.t) && p.t >= 0,
  );
}
export function remember(id: string, v: HTMLVideoElement) {
  if (!id || v.seeking || !v.duration || (!v.ended && v.paused)) return;
  try {
    const old = records();
    if (
      !v.ended &&
      old[0]?.id === id &&
      Math.floor(old[0].t) === Math.floor(v.currentTime)
    )
      return;
    const rest = old.filter((p) => p.id !== id);
    if (!v.ended) rest.unshift({ id, t: v.currentTime });
    localStorage.setItem(key, JSON.stringify(rest.slice(0, 6)));
  } catch {
    /* Playback stays available without browser storage. */
  }
}
export function LocalResume({
  media,
  play,
}: {
  media: readonly { id: string; title: string; duration: number }[];
  play: (id: string, t: number) => void;
}) {
  const [positions, setPositions] = useState<Position[]>(() => {
    try {
      return records();
    } catch {
      return [];
    }
  });
  const recent = positions.flatMap((p) => {
    const item = media.find((m) => m.id === p.id);
    return item ? [{ ...p, title: item.title, duration: item.duration }] : [];
  });
  if (!recent.length) return null;
  return (
    <section className="localResume">
      <h2>继续播放</h2>
      <div>
        {recent.map((p) => (
          <div className="localItem" key={p.id}>
            <button onClick={() => play(p.id, p.t)}>
              <Play />
              <span>
                {p.title}
                <small>
                  本地媒体　{time(p.t)} / {time(p.duration)}
                </small>
              </span>
            </button>
            <button
              aria-label={"移除播放记录 " + p.title}
              onClick={() => {
                try {
                  const next = records().filter((x) => x.id !== p.id);
                  localStorage.setItem(key, JSON.stringify(next));
                  setPositions(next);
                } catch {
                  return;
                }
              }}
            >
              <X />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
