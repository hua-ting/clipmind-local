"""Score the live local library against the reference timestamps. Standard library only."""

from pathlib import Path
import csv
import os
import json
from statistics import median
from urllib.parse import urlencode
from urllib.request import urlopen

base = "http://127.0.0.1:" + str(int(os.getenv("CLIPMIND_PORT", "18731"))) + "/api/"


def get(path):
    with urlopen(base + path, timeout=90) as reply:
        return json.load(reply)


def evaluate():
    here = Path(__file__).parent
    mapping = {
        "py0": "5c35ed4e",
        "py5": "2e722246",
        "ai1": "4baa27d6",
        "cache": "f6b93007",
        "queue": "709ef46a",
    }
    ids = {
        m["id"]: k
        for m in get("media")
        for k, v in mapping.items()
        if m["id"].startswith(v)
    }
    scores = {"cs50": [], "zh": []}
    with (here / "results.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            [
                "问题",
                "目标媒体",
                "参考秒数",
                "第1条",
                "第2条",
                "第3条",
                "10秒内首个命中排名",
                "该条误差（秒）",
            ]
        )
        for line in (
            (here / "questions.txt").read_text(encoding="utf-8-sig").splitlines()
        ):
            key, times, q = line.split("|")
            if key not in ids.values():
                continue
            targets = [float(s) for s in times.split(",")]
            results = get("search?" + urlencode(dict(q=q, limit=3, source="speech")))
            errors = [
                round(min(abs(row["start"] - t) for t in targets), 2)
                if ids.get(row["id"]) == key
                else 1e6
                for row in results
            ]
            idx = next((i for i, e in enumerate(errors) if e <= 10), None)
            scores["zh" if key in ("cache", "queue") else "cs50"].append(errors)
            labels = [
                ids.get(row["id"], "other") + " @ " + str(row["start"])
                for row in results
            ]
            writer.writerow(
                [
                    q,
                    key,
                    times,
                    *labels,
                    idx + 1 if idx is not None else "-",
                    errors[idx] if idx is not None else "-",
                ]
            )
    for name, group in scores.items():
        if not group:
            continue
        errors = [next(e for e in g if e <= 10) for g in group if min(g) <= 10]
        print(
            name,
            len(group),
            "top1 +/-10",
            sum(g[0] <= 10 for g in group),
            "top3 +/-10",
            len(errors),
            "top3 +/-5",
            sum(min(g) <= 5 for g in group),
            "median of hits",
            median(errors) if errors else "-",
        )


if __name__ == "__main__":
    evaluate()
