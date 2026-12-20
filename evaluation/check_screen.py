"""End-to-end checks for the three bundled demos, against a running instance."""

import json
from urllib.request import urlopen
from urllib.parse import urlencode
from pathlib import Path
import hashlib
import os

base = "http://127.0.0.1:" + str(int(os.getenv("CLIPMIND_PORT", "18731"))) + "/api/"


def get(path):
    with urlopen(base + path, timeout=60) as r:
        return json.load(r)


def demo(name):
    return hashlib.sha256(
        (Path(__file__).resolve().parents[1] / "demo" / (name + ".mp4")).read_bytes()
    ).hexdigest()


if __name__ == "__main__":
    media = get("media")
    for name, term, seconds in [
        ("code", "cache.put", [29, 43]),
        ("queue", "唯一标识", [28]),
        ("cache", "让过期时间错开", [25]),
    ]:
        key = demo(name)
        matches = get(
            "search?" + urlencode({"q": term, "source": "screen", "limit": 40})
        )
        times = [
            h["start"] for h in matches if h["id"] == key and h["source"] == "screen"
        ]
        assert all(any(abs(t - s) <= 2 for t in times) for s in seconds), (term, times)
        print(term, times)
    transcript = get("media/" + demo("code") + "/transcript")
    assert all("cache.put" not in row["text"].lower() for row in transcript["segments"])
    assert get("tasks")["online"]
    print("PASS: visual-only code, slide matches, queue online")
