export const sessionChanged = "clipmind-community-session";

export async function community<T>(
  path: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const response = await fetch("/api/community/" + path, {
    method,
    cache: "no-store",
    headers:
      method === "GET"
        ? undefined
        : {
            "Content-Type": "application/json",
            "X-ClipMind": "local",
          },
    body: body && JSON.stringify(body),
  });
  if (
    response.ok &&
    method === "POST" &&
    /^session\/(login|register|logout)$/.test(path)
  ) {
    window.dispatchEvent(new Event(sessionChanged));
    try {
      localStorage.setItem(sessionChanged, String(Date.now()));
    } catch {
      /* Same-tab notification remains available. */
    }
  }
  if (
    response.status === 401 &&
    !path.startsWith("session/") &&
    path !== "progress"
  )
    window.dispatchEvent(new Event(sessionChanged));
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw Error(data.message || "操作失败，请重试。");
  return data;
}
