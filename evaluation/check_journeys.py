"""Drive a disposable local server with real browser controls. No test writes to the user's library."""
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from check_community_db import ROOT, serve

(ROOT/"local").mkdir(exist_ok=True)
with TemporaryDirectory(dir=ROOT/"local") as tmp:
    folder=Path(tmp)
    env={k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG"))}
    env.update(CLIPMIND_STORE="files", CLIPMIND_QUEUE="local", CLIPMIND_PYTHON=sys.executable)
    # Real MP4 upload and playback. Keep index generation deterministic and offline.
    worker=folder/"worker"
    worker.mkdir()
    (worker/"main.py").write_text("""
import sys, json
from pathlib import Path
out=Path(sys.argv[2])
for name, data in {
    "summary": {"frames":[], "count":2, "duration":78,"timing":{}},
    "screen": {"rows":[]}, "frames": {},
    "transcript":{"segments":[{"start":0,"end":5,"text":"缓存概念"},{"start":16,"end":21,"text":"缓存命中"}]}
}.items():
    (out/(name+".json")).write_text(json.dumps(data))
""",encoding="utf8")
    with serve(folder,env) as api:
        env["CLIPMIND_TEST_PORT"]=api.base.split(":")[-1]
        if len(sys.argv)==1:
            env["CLIPMIND_PORT"]=env["CLIPMIND_TEST_PORT"]
            subprocess.run(["node","check-welcome.mjs"],cwd=ROOT/"web",env=env,check=True)
        subprocess.run(["node","check-journeys.mjs",*sys.argv[1:]],cwd=ROOT/"web",env=env,check=True)
