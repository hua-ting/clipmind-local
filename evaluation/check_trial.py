"""Validate scoring in both orders. Examples never enter the participant directory."""
from pathlib import Path
import json
from tempfile import TemporaryDirectory
from uuid import uuid4
from trial_report import summarize

with TemporaryDirectory() as tmp:
    folder=Path(tmp)
    assert summarize(folder)["seconds_median"] is None
    for i in (0,1):
        row=dict(version=1,id=str(uuid4()),order=i,first=0,last=0,seconds=20+i,rating=2,
                 question="private sample", note="")
        (folder/f"{i}.json").write_text(json.dumps(row))
    (folder/"dup.json").write_text(json.dumps(row))
    (folder/"bad.json").write_text("{")
    (folder/"extra.json").write_text(json.dumps(dict(row,user="test")))
    (folder/"invalid.json").write_text(json.dumps(dict(row,first=True)))
    result=summarize(folder)
    assert result["improved"]==result["regressed"]==result["duplicate"]==1
    assert result["sessions"]==2 and result["invalid"]==3 and result["seconds_median"]==20.5
    assert result["before_correct"]==result["after_correct"]==1
    assert result["questions"]==2 and "private sample" not in json.dumps(result)
    print("PASS both orders, paired outcomes, deduplication, strict validation and privacy")
