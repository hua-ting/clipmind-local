"""Index only bundled samples and exercise the real local video pipeline. No personal library."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

from check_community_db import ROOT, serve, start
from tempfile import TemporaryDirectory


def run(folder, args):
    env={k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG", "SERVER_", "SPRING_"))}
    env.update(CLIPMIND_STORE="files", CLIPMIND_QUEUE="local", CLIPMIND_MODELS=str(start.state/"models"),
               CLIPMIND_PYTHON=sys.executable)
    shutil.copytree(ROOT/"worker",folder/"worker",ignore=shutil.ignore_patterns("__pycache__"))
    (folder/"demo").mkdir()
    for name in ["queue.mp4","code.mp4"]:
        shutil.copy2(ROOT/"demo"/name,folder/"demo"/name)
    with serve(folder,env,"--server.address=127.0.0.1","--server.servlet.session.cookie.name=ENGINEERING") as api:
        previous=[]
        for _ in range(360):
            items=api("/api/media")
            states=[m.get("status") for m in items]
            if states!=previous:
                print(states,flush=True)
                previous=states
            assert len(items)==2 and "FAILED" not in states
            if states==["READY","READY"]:
                break
            time.sleep(1)
        else:
            raise TimeoutError("The two sample recordings did not finish indexing")
        print("Ready",api.base,flush=True)
        if args.hold:
            print("Press Ctrl+C to stop",flush=True)
            while True:
                time.sleep(1)
        if args.record and not env.get("FFMPEG"):
            import imageio_ffmpeg
            env["FFMPEG"]=imageio_ffmpeg.get_ffmpeg_exe()
        subprocess.run(["node","demo.mjs",api.base,"--engineering",*(["--record"] if args.record else [])],
                       cwd=ROOT/"web",env=env,check=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--record",action="store_true")
    parser.add_argument("--hold",action="store_true",help="Leave the isolated studio open for manual trials")
    opts=parser.parse_args()
    try:
        with TemporaryDirectory(prefix="showcase-",dir=ROOT/"local") as tmp:
            run(Path(tmp),opts)
    except KeyboardInterrupt:
        pass
