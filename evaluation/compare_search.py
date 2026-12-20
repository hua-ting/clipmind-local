"""Run from the repo root with the installed runtime. Never touches the personal library."""
import argparse
import json
import secrets

import math
import os
import shutil
import sys
import time
from pathlib import Path

from tempfile import TemporaryDirectory

from check_assistant import CASES, events
from check_community_db import ROOT, serve, start


def load(name):
    rows = []
    for line in (ROOT / "evaluation" / (name + ".tsv")).read_text(encoding="utf-8").splitlines():
        target, query = line.split("\t")
        rows.append((query, target))
    return rows


def score(rows):
    relevant = [r for r in rows if r["target"] != "-"]
    negatives = [r for r in rows if r["target"] == "-"]
    ranks = [r["links"].index(r["target"]) + 1 if r["target"] in r["links"] else 0 for r in relevant]
    times = sorted(r["ms"] for r in rows)
    return dict(n=len(ranks), top1=ranks.count(1), top3=sum(0 < r <= 3 for r in ranks),
                mrr4=round(sum(1/r for r in ranks if r)/len(ranks), 3),
                negatives=len(negatives), rejected=sum(not r["links"] for r in negatives),
                p95_ms=times[math.ceil(.95*len(times))-1])


def evaluate(semantic, groups):
    with TemporaryDirectory(dir=ROOT/"local") as tmp:
        folder = Path(tmp)
        if semantic:
            shutil.copytree(ROOT/"worker", folder/"worker", ignore=shutil.ignore_patterns("__pycache__"))
        env = {k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG"))}
        env.update(CLIPMIND_STORE="files", CLIPMIND_COMMUNITY_STORE="files", CLIPMIND_QUEUE="local",
                   CLIPMIND_MODELS=str(start.state/"models"), CLIPMIND_PYTHON=sys.executable)
        output = {}
        trial_password = secrets.token_urlsafe(24)
        with serve(folder, env, "--server.address=127.0.0.1") as api:
            api("session/register", dict(username="owner", password=trial_password))
            for name, cases in groups.items():
                api("session/register", dict(username=name, password=trial_password))
                rows = []
                for q, target in cases:
                    before = time.perf_counter()
                    data = events(api("assistant/ask", dict(username=name, question=q, scope="all", provider="extract")))
                    ms = round(1000*(time.perf_counter()-before), 1)
                    assert data[0]["type"] == "evidence" and data[-1]["type"] == "saved"
                    assert data[0]["value"]["semantic"] == semantic, "Check installed encoder"
                    links = [r["link"].removeprefix("#course/") for r in data[0]["value"]["sources"]]
                    rows.append(dict(query=q, target=target, links=links, ms=ms))
                output[name] = dict(summary=score(rows), cases=rows)
                print("hybrid" if semantic else "lexical", name, score(rows), flush=True)
            api("session/login", dict(username="owner", password=trial_password))
            counters=api("admin")["data"]["runtime"]
            count=sum(len(cases) for cases in groups.values())
            assert counters["answerCount"] == counters["searchCount"] == count
            assert counters["answerErrors"] == 0
            assert counters["emptyCount"] == sum(not row["links"] for data in output.values() for row in data["cases"])
            output["runtime"] = counters
            print("Server P95 (ms)", {k:round(v/1e6,2) for k,v in counters.items() if k.endswith("P95")})
        return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lexical-only", action="store_true")
    parser.add_argument("--gate", action="store_true", help="Check offline retrieval floors")
    parser.add_argument("--dev", action="store_true")
    parser.add_argument("--output", type=Path, default=ROOT/"local"/"search-results.json")
    options = parser.parse_args()
    (ROOT/"local").mkdir(exist_ok=True)
    groups = dict(original=CASES, paraphrases=load("paraphrases"))
    if not options.dev:
        groups["unseen"] = load("unseen")
    results = dict(lexical=evaluate(False, groups))
    if not options.lexical_only:
        results["hybrid"] = evaluate(True, groups)
    options.output.write_text(json.dumps(results, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

    if options.gate:
        lexical = results["lexical"]
        assert lexical["original"]["summary"]["top1"] >= 29, "original questions regressed"
        assert lexical["paraphrases"]["summary"]["top3"] >= 24, "paraphrases regressed"
        if not options.dev:
            assert lexical["unseen"]["summary"]["top3"] >= 24, "other chapters regressed"
            assert lexical["unseen"]["summary"]["rejected"] >= 6, "too many unrelated sources"
