"""Aggregate voluntary trial exports locally. Do not send files to any service."""
import argparse
from collections import Counter
import json
from pathlib import Path
from statistics import median
from uuid import UUID

FIELDS = set("version id order first last seconds rating question note".split())


def valid(doc):
    if not isinstance(doc,dict) or set(doc) != FIELDS:
        return False
    if not isinstance(doc["id"],str) or str(UUID(doc["id"])) != doc["id"]:
        return False
    limits = dict(version=(1,1), order=(0,1), first=(0,2), last=(0,2),
                  seconds=(0,86400), rating=(1,3))
    return (all(type(doc[k]) is int and lo <= doc[k] <= hi for k,(lo,hi) in limits.items())
            and all(isinstance(doc[k],str) and len(doc[k])<=n for k,n in (("question",240),("note",400))))


def summarize(folder):
    unique = {}
    ignored = Counter()
    for file in sorted(folder.glob("*.json")):
        try:
            if not file.is_file() or file.is_symlink() or file.stat().st_size > 16000:
                raise ValueError
            row = json.loads(file.read_text(encoding="utf-8-sig"))
            if not valid(row):
                raise ValueError
        except (ValueError, OSError, RecursionError):
            ignored["invalid"] += 1
            continue
        if row["id"] in unique:
            ignored["duplicate"] += 1
            continue
        unique[row["id"]] = row
    changes, ratings = Counter(), Counter()
    for row in unique.values():
        before = row["first"] == 1-row["order"]
        after = row["last"] == row["order"]
        changes[(before,after)] += 1
        ratings[row["rating"]] += 1
    return dict(sessions=len(unique), invalid=ignored["invalid"], duplicate=ignored["duplicate"],
                before_correct=changes[True,False]+changes[True,True],
                after_correct=changes[False,True]+changes[True,True],
                improved=changes[False,True], regressed=changes[True,False],
                clarity={name:ratings[i+1] for i,name in enumerate(["hard","ok","clear"])},
                seconds_median=median(r["seconds"] for r in unique.values()) if unique else None,
                questions=sum(bool(r["question"].strip()) for r in unique.values()),
                comments=sum(bool(r["note"].strip()) for r in unique.values()))


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    args=parser.parse_args()
    if not args.folder.is_dir():
        parser.error("需要指定一个仅含反馈文件的目录。")
    print(json.dumps(summarize(args.folder),ensure_ascii=False,indent=2))
