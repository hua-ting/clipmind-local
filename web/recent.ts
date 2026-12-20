import { courses } from "./courses";
export const storage = (u: string) =>
  "clipmind.recent.courses." + (u || "guest");
export function recent(u: string): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(storage(u)) || "[]");
    return Array.isArray(ids)
      ? ids.filter((id) => courses.some((c) => c.id === id)).slice(0, 6)
      : [];
  } catch {
    return [];
  }
}
export function rememberCourse(u: string, id: string) {
  try {
    localStorage.setItem(
      storage(u),
      JSON.stringify([id, ...recent(u).filter((s) => s !== id)].slice(0, 6)),
    );
  } catch {
    /* Optional local signal */
  }
}
