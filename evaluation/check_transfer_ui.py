"""Exercise the production UI and upload API with disposable local storage."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from check_community_db import ROOT, serve

(ROOT/"local").mkdir(exist_ok=True)
with TemporaryDirectory(dir=ROOT/"local") as tmp:
    folder = Path(tmp)
    env = {k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG"))}
    env.update(CLIPMIND_STORE="files", CLIPMIND_QUEUE="local", CLIPMIND_PYTHON=sys.executable)
    worker = folder / "worker"
    worker.mkdir()
    (worker/"main.py").write_text("""
from pathlib import Path
import sys
p = Path(sys.argv[2])
(p/"summary.json").write_text('{"frames":[],"count":0,"duration":0}')
for name in ['screen.json','transcript.json','frames.json']:
    (p/name).write_text('{}')
""", encoding="utf8")
    with serve(folder, env) as api:
        env.update(CLIPMIND_TEST_PORT=api.base.split(":")[-1])
        subprocess.run(["node", "check-transfers.mjs"], cwd=ROOT/"web", env=env, check=True)
        assert len(api("/api/media")) == 1
        assert not any((folder/"library"/".transfers").glob("*/*.part"))
