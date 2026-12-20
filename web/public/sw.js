// Network first. Only the explicit, public, self-contained lesson edition may be replayed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  const url = new URL(req.url);
  if (
    url.origin !== self.location.origin ||
    url.search ||
    !["/", "/index.html"].includes(url.pathname)
  )
    return;
  event.respondWith(
    fetch(req).catch(async (error) => {
      const lesson = await caches.match("/offline.html", {
        cacheName: "clipmind-lessons-v1",
      });
      if (!lesson) throw error;
      return lesson;
    }),
  );
});
