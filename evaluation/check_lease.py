"""Exercise startup, failed output validation and live cancellation against real SQL and Redis."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from concurrent.futures import ThreadPoolExecutor
from check_reliability import ROOT, main, serve, eventually


def scenario(folder, db, env, stop):
    key = "a"*64
    target = folder/"library"/key
    target.mkdir(parents=True)
    (target/"input.json").write_text(json.dumps(dict(id=key, file="original.mp4", title="sample")))
    for name in ["summary.json","screen.json","transcript.json","frames.json","index.npz"]:
        (target/name).write_text("{}")
    worker = folder/"worker"
    worker.mkdir()
    (worker/"main.py").write_text("""
import sys,time
from pathlib import Path
p=Path(sys.argv[2])
count=p/"runs"
n=int(count.read_text())+1 if count.exists() else 1
count.write_text(str(n))
if n==1:
    print("OCR 90",flush=True)
    time.sleep(45)
    (p/"stale").touch()
if n==2:
    (p/"index.npz").unlink()
if n>=3:
    (p/"index.npz").write_text("{}")
""")
    db.execute("INSERT INTO clipmind.job(media_id,state,attempt) VALUES(%s,'DEAD',3)",(key,))

    def state():
        return db.execute("SELECT state,attempt FROM clipmind.job WHERE media_id=%s",(key,)).fetchone()

    def runs():
        return int((target/"runs").read_text() or 0) if (target/"runs").exists() else 0

    with serve(folder,env,"--server.address=127.0.0.1") as api:
        assert api("/api/media")[0]["status"] == "FAILED"
        with ThreadPoolExecutor(max_workers=6) as pool:
            list(pool.map(lambda _:api("/api/media/"+key+"/retry",{}),range(6)))
        eventually(lambda:runs()==1)
        assert state()==("RUN",1)
        assert api("/api/media")[0]["status"] not in ("READY","OCR")
        db.execute("UPDATE clipmind.job SET expires=now()-interval '1 second' WHERE media_id=%s",(key,))
        elapsed=eventually(lambda:state()==("DONE",3),18)
        eventually(lambda:api("/api/media")[0]["status"]=="READY")
        assert not (target/"stale").exists() and runs()==3
        print("PASS concurrent retries, lease revoked during OCR, incomplete second attempt, DONE in",elapsed,"s")
    # Crash between producing all output files and recording a successful commit.
    db.execute("UPDATE clipmind.job SET state='WAIT',attempt=0,available=now()+interval '9 seconds' WHERE media_id=%s",(key,))
    assert db.execute("SELECT count(*) FROM clipmind.outbox").fetchone()[0]==0
    with serve(folder,env,"--server.address=127.0.0.1") as api:
        assert api("/api/media")[0]["status"]=="QUEUED"
        assert db.execute("SELECT count(*) FROM clipmind.outbox").fetchone()[0]==1
        eventually(lambda:state()==("DONE",1))
        eventually(lambda:api("/api/media")[0]["status"]=="READY")
        assert runs()==4 and db.execute("SELECT count(*) FROM clipmind.outbox").fetchone()[0]==0
    with serve(folder,env,"--server.address=127.0.0.1") as api:
        assert api("/api/media")[0]["status"]=="READY" and runs()==4 and state()==("DONE",1)
        print("PASS WAIT with missing outbox repaired, DONE survives restart without duplicate execution")


if __name__=="__main__":
    with TemporaryDirectory(dir=ROOT/"local") as tmp:
        main(Path(tmp), scenario)
