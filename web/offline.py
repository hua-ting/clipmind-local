"""Pack the learning UI into a single file after npm run build."""

import base64
from pathlib import Path
import re

dist = Path(__file__).resolve().parent / "dist-standalone"
page = (dist / "index.html").read_text(encoding="utf8")


# The installable fallback and the file edition must never request web resources.
page = re.sub(r'<link rel="(?:manifest|apple-touch-icon)" [^>]*>', "", page)
page = re.sub(r"<script>.*?</script>", "", page, flags=re.S)


def asset(extension):
    (path,) = (dist / "assets").glob("*." + extension)
    return path.read_text(encoding="utf8")


def image(path):
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    mime = "image/svg+xml" if path.suffix == ".svg" else "image/webp"
    return f"data:{mime};base64," + data


js = asset("js")
css = asset("css")
if "</script" in js.lower() or "</style" in css.lower():
    raise ValueError("Unexpected closing tag in bundle")
page = re.sub(
    r'<script [^>]*src="/assets/[^"]+"></script>',
    lambda _: '<script type="module">' + js + "</script>",
    page,
)
page = re.sub(
    r'<link rel="stylesheet" [^>]+>', lambda _: "<style>" + css + "</style>", page
)
# The file edition opens directly into courses. Cover-only JS never runs there.
for path in [dist / "mark.svg", *(dist / "art").glob("*.webp")]:
    page = page.replace("/" + path.relative_to(dist).as_posix(), image(path))
if (
    "/assets/index-" in page
    or "<style>" not in page
    or '<script type="module">' not in page
):
    raise ValueError("Check the Vite bundle layout")
(dist.parent / "ClipMind.html").write_text(page, encoding="utf8")
fallback = page.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-offline="true">')
(dist.parent / "dist" / "offline.html").write_text(fallback, encoding="utf8")

# Standalone invitation with no accounts, telemetry or network dependencies.
invitation = page.replace('<script type="module">', '<script>if (!location.hash) location.hash="trial"</script><script type="module">', 1)
out = dist.parents[1]/"local"/"ClipMind-trial.html"
out.parent.mkdir(exist_ok=True)
out.write_text(invitation, encoding="utf8")
