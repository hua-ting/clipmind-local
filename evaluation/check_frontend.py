"""Check the actual Vite preload graph, compressed transfer budgets and public fallback."""
import gzip
import json
from pathlib import Path
import re
import struct

dist = Path(__file__).resolve().parents[1] / "web" / "dist"
index = (dist / "index.html").read_text(encoding="utf-8")
assets = re.findall(r'(?:src|href)="/(assets/[^"]+)"', index)
assert any(x.startswith("assets/index-") for x in assets)
assert not any(re.match(r"assets/(main|courses|admin|studio|garden|tour)-", x) for x in assets), assets


def budget(name, files, limit):
    size = sum(len(gzip.compress(path.read_bytes(), compresslevel=6)) for path in files)
    print(f"{name}: {size:,} bytes gzip (budget {limit:,})")
    assert 0 < size <= limit, name


budget("Landing JS", [dist/x for x in assets if x.endswith(".js")], 90000)
budget("Shared CSS", [dist/x for x in assets if x.endswith(".css")], 39000)
budget("Platform chunk", (dist/"assets").glob("main-*.js"), 82000)
for chunk in ("admin", "garden", "tour"):
    assert list((dist/"assets").glob(chunk+"-*.js")), chunk
manifest = json.loads((dist/"manifest.webmanifest").read_bytes())
assert manifest["start_url"] == "/#discover"
assert {item["sizes"] for item in manifest["icons"]} == {"192x192", "512x512"}
for item in manifest["icons"]:
    png = (dist/item["src"].lstrip("/")).read_bytes()
    assert png[:8] == bytes.fromhex("89504e470d0a1a0a")
    assert "%dx%d" % struct.unpack(">II", png[16:24]) == item["sizes"]
assert (dist/"sw.js").stat().st_size
page = (dist/"offline.html").read_text(encoding="utf8")
assert 'data-offline="true"' in page and len(page.encode()) <= 10_500_000
assert not re.search(r'<(?:script|link) [^>]*(?:href|src)="/', page)
assert "data:image/webp;base64," in page
print("PASS install icons and self-contained offline HTML")
