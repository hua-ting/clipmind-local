export type CourseAnchor = { chapterTitle?: string; second?: number };

export function parseTimecode(value: string): number | undefined {
  const text = value.trim();
  if (!/^(?:\d{1,2}:)?\d{1,2}:[0-5]\d$/.test(text)) return undefined;
  const parts = text.split(":").map(Number);
  if (parts.length === 3 && parts[1] >= 60) return undefined;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export function formatTimecode(second: number): string {
  const hours = Math.floor(second / 3600);
  const minutes = Math.floor((second % 3600) / 60);
  const seconds = String(second % 60).padStart(2, "0");
  return hours
    ? hours + ":" + String(minutes).padStart(2, "0") + ":" + seconds
    : minutes + ":" + seconds;
}

export function anchorLabel(anchor: CourseAnchor): string {
  return [
    anchor.chapterTitle,
    anchor.second === undefined ? "" : formatTimecode(anchor.second),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function timedSource(
  source: string,
  second?: number,
): string | undefined {
  if (second === undefined) return undefined;
  const url = new URL(source);
  const host = url.hostname;
  const youtube =
    ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host) &&
    url.pathname === "/watch" &&
    url.searchParams.has("v");
  const shortYoutube =
    host === "youtu.be" && /^\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname);
  const bilibili =
    ["bilibili.com", "www.bilibili.com", "m.bilibili.com"].includes(host) &&
    /^\/video\/[a-zA-Z0-9]+\/?$/.test(url.pathname);
  if (!youtube && !shortYoutube && !bilibili) return undefined;
  url.searchParams.delete("start");
  if (/^#(?:t|start)=/i.test(url.hash)) url.hash = "";
  url.searchParams.set("t", String(second));
  return url.href;
}
