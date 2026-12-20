export const fallback = document.documentElement.dataset.offline === "true";
export const standalone = location.protocol === "file:" || fallback;
export const studioEnabled =
  !standalone && document.documentElement.dataset.studio !== "off";
export const studioUrl = "/studio.html?from=learning#work";

// Old bookmarks and timestamp links should go straight to the studio without loading an account.
export function redirectStudio() {
  if (!studioEnabled) return false;
  const hash = location.hash;
  if (
    !/^#work(?:\/|$)/.test(hash) &&
    (hash || !new URLSearchParams(location.search).has("media"))
  )
    return false;
  location.replace("/studio.html" + location.search + (hash || "#work"));
  return true;
}
