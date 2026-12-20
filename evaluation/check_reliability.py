"""Isolated local HTTP benchmark and interruption tests. No production data or AI calls."""
import hashlib
import http.client
import json
import os
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import psycopg
from check_community_db import ROOT, database, free_port, serve, start
from broker import launch_broker

CONCURRENCY = 12
PER_CLIENT = 700
PHOTO = "/api/community/notes/photo"
PART = b"a" * (4 * 1024 * 1024)
TAIL = b"final bytes"
FULL_PARTS = 32
HALF = FULL_PARTS // 2


def payload(index):
    return PART if not index else bytes([index]) * len(PART)
OWNER = dict(username="owner", password="testing_123456")


def connect(api):
    return http.client.HTTPConnection(urlsplit(api.base).netloc, timeout=15)


def request(api, path, method="GET", body=None, status=200, **headers):
    conn = connect(api)
    try:
        conn.request(method, path, body, {"X-ClipMind": "local", **headers})
        res = conn.getresponse()
        raw = res.read()
        assert res.status == status, (path, res.status, raw[:250])
        if status == 429:
            assert int(res.getheader("Retry-After")) > 0
        return json.loads(raw) if raw else None
    finally:
        conn.close()


def put(api, upload, index, data, status=200, digest=None):
    return request(api, f"{upload}/{index}", "PUT", data, status,
                   **{"Content-Type": "application/octet-stream",
                      "X-Part-SHA256": digest or hashlib.sha256(data).hexdigest()})


def bench(api):
    def batch(n):
        client = connect(api)
        durations = []
        try:
            for _ in range(n):
                begin = time.perf_counter()
                client.request("GET", PHOTO)
                res = client.getresponse()
                data = res.read()
                durations.append((time.perf_counter() - begin) * 1000)
                assert res.status == 200 and len(data) == len(reference)
            assert data == reference
            return durations
        finally:
            client.close()

    client = connect(api)
    client.request("GET", PHOTO)
    reference = client.getresponse().read()
    client.close()
    assert len(json.loads(reference)) == 100
    with ThreadPoolExecutor(CONCURRENCY) as pool:
        list(pool.map(batch, [25] * CONCURRENCY))
        before = api("/api/performance")
        begin = time.perf_counter()
        samples = sorted(ms for group in pool.map(batch, [PER_CLIENT] * CONCURRENCY) for ms in group)
        elapsed = time.perf_counter() - begin
        diff = {k: v - before[k] for k, v in api("/api/performance").items()}
    size = len(samples)
    assert diff["misses"] + diff["memory"] + diff["redis"] == size
    return dict(requests=size, concurrency=CONCURRENCY, bytes=len(reference),
                prepare_us=round(diff.pop("readNanos")/size/1000, 3),
                requests_s=round(size/elapsed, 1), p50_ms=round(samples[size//2], 2),
                p95_ms=round(samples[int(size*.95)-1], 2), **diff)


def eventually(probe, timeout=25):
    start_time = time.monotonic()
    while time.monotonic() - start_time < timeout:
        if probe():
            return round(time.monotonic() - start_time, 2)
        time.sleep(.15)
    raise TimeoutError("expected state not observed")


def interactions(api, note, route):
    api("session/register", dict(OWNER, username="reader"))
    cookie = api.cookies()
    assert cookie

    def toggle(path, field):
        def call(_):
            return request(api, path, "PUT", json.dumps({field: True, "username": "reader"}),
                           **{"Content-Type": "application/json", "Cookie": cookie})
        with ThreadPoolExecutor(8) as pool:
            return list(pool.map(call, range(12)))

    assert all(r["helpfulCount"] == 1 for r in toggle(PHOTO+"/"+note+"/helpful", "helpful"))
    assert all(r["favoriteCount"] == 1 for r in toggle("/api/community/learning-routes/"+route+"/saved", "saved"))
    assert next(n for n in api("notes/photo") if n["id"] == note)["helpful"]
    public = next(n for n in request(api, PHOTO) if n["id"] == note)
    assert not public["editable"] and not public["helpful"] and public["helpfulCount"] == 1
    api("session/login", OWNER)
    api("notes/photo/"+note, dict(version=1, wasWithdrawn=False, withdrawn=True,
        chapter=public["chapter"], summary=public["summary"]), verb="PUT")
    assert all(n["id"] != note for n in request(api, PHOTO))
    assert any(n["id"] == note and n["withdrawn"] for n in api("notes/photo"))
    # One pending file per request, never exceed the storage quota.
    for _ in range(30):
        record = api("/api/uploads", dict(name="cancel.mp3",size=1))
        api("/api/uploads/"+record["id"], status=204, verb="DELETE")
    request(api, "/api/uploads", "POST", '{"name":"cancel.mp3","size":1}', 429,
            **{"Content-Type":"application/json", "Cookie":api.cookies()})


def check(folder, db, env, stop_broker):
    # Only the test worker is synthetic. The HTTP server, queue, database and retry loop are real.
    worker = folder / "worker"
    worker.mkdir()
    (worker / "main.py").write_text("""
import sys, time, os
from pathlib import Path
p = Path(sys.argv[2])
with (p / 'runs').open('a') as runs:
    print(time.time(),file=runs)
if not (p / 'interrupt').exists():
    (p / 'interrupt').write_text(str(time.time()))
    os._exit(17)
for f in ['transcript.json','summary.json','screen.json','frames.json','index.npz']:
    (p / f).write_text('{}')
""", encoding="utf8")
    results = {}
    with serve(folder, env, "--clipmind.metrics=true", "--clipmind.notes-cache=false") as api:
        api("session/register", OWNER)
        for i in range(100):
            note = api("notes/photo", dict(chapter=i % 3, summary=f"第{i}次记录。" + "镜头贴近桌面，观察窗边的光影。" * 4))
        route = api("learning-routes", dict(title="入门", category="摄影剪辑", shared=True, listed=True,
            description="第一门课", steps=[dict(kind="course", id="photo")]))
        results["uncached"] = [bench(api) for _ in range(3)]
        assert all(row["misses"] == CONCURRENCY * PER_CLIENT for row in results["uncached"])
        size=FULL_PARTS*len(PART)+len(TAIL)
        ticket = api("/api/uploads", dict(name="resume.mp4", size=size))
        upload = "/api/uploads/" + ticket["id"]
        put(api, upload, 0, PART, 422, "0"*64)
        digest=hashlib.sha256()
        written=time.perf_counter()
        for i in range(HALF):
            block=payload(i)
            put(api,upload,i,block)
            digest.update(block)
        elapsed=time.perf_counter()-written
        api(upload+"/complete", {}, 409)
        api("/api/uploads", dict(name="large.mp4", size=2**31+1), 413)
        assert len(request(api, PHOTO)) == 100
    with serve(folder, env, "--clipmind.metrics=true") as api:
        assert set(api(upload)["hashes"]) == set(map(str,range(HALF)))
        put(api, upload, 0, PART)
        written=time.perf_counter()
        for i in range(HALF,FULL_PARTS):
            block=payload(i)
            put(api,upload,i,block)
            digest.update(block)
        digest.update(TAIL)
        put(api, upload, FULL_PARTS, TAIL)
        results["transfer"]=dict(bytes=size,resumed_bytes=HALF*len(PART),
                                 write_seconds=round(elapsed+time.perf_counter()-written,3))
        put(api, upload, FULL_PARTS, b"x"*len(TAIL), 409)
        part = folder/"library"/".transfers"/ticket["id"]/f"{FULL_PARTS}.part"
        part.write_bytes(b"x"*len(TAIL))
        api(upload+"/complete", {}, 409)
        assert set(api(upload)["hashes"]) == set(map(str,range(FULL_PARTS)))
        put(api, upload, FULL_PARTS, TAIL)
        with ThreadPoolExecutor(3) as pool:
            media = list(pool.map(lambda _: request(api, upload+"/complete", "POST", b""), range(3)))
        key = digest.hexdigest()
        assert {r["id"] for r in media} == {key}
        path = folder/"library"/key
        with (path/"original.mp4").open("rb") as source:
            assert hashlib.file_digest(source,"sha256").hexdigest()==key
        assert not part.exists()

        def done():
            return db.execute("SELECT state,attempt FROM clipmind.job WHERE media_id=%s", (key,)).fetchone() == ("DONE",2)

        eventually(done)
        results["worker_recovery_s"] = round(time.time()-float((path/"interrupt").read_text()), 2)
        assert len((path/"runs").read_text().splitlines()) == 2
        assert db.execute("SELECT count(*) FROM clipmind.outbox").fetchone()[0] == 0
        for attempt, expected in [(1,"DONE"),(3,"DEAD")]:
            db.execute("UPDATE clipmind.job SET state='RUN',attempt=%s,lease=gen_random_uuid(),expires=now()-interval '1 second' WHERE media_id=%s", (attempt,key))
            results["expired_to_"+expected+"_s"] = eventually(lambda: db.execute("SELECT state FROM clipmind.job WHERE media_id=%s",(key,)).fetchone()[0]==expected)
        eventually(lambda: api("/api/media")[0]["status"] == "FAILED")
        api("/api/media/"+key+"/retry", {})
        eventually(lambda: api("/api/media")[0]["status"] == "READY")
        assert len(request(api, PHOTO)) == 100
        time.sleep(2.2)
        assert len(request(api, PHOTO)) == 100
        warm=api("/api/performance")
        assert warm["redis"]>0 and warm["redisGets"]>=2 and warm["redisErrors"]==0
        for _ in range(3):
            time.sleep(2.1)
            assert len(request(api, PHOTO))==100
        probe=api("/api/performance")
        results["l2_probe"]={k:probe[k]-warm[k] for k in ("redis","redisGets","misses","redisErrors")}
        assert results["l2_probe"]==dict(redis=3,redisGets=3,misses=0,redisErrors=0)
        results["cached"] = [bench(api) for _ in range(3)]
        assert all(r["memory"] > 0 and r["redisErrors"] == 0 for r in results["cached"])
        assert {r["bytes"] for r in results["cached"]} == {r["bytes"] for r in results["uncached"]}
        eventually(lambda: api("note-traffic").get("photo", 0) >= CONCURRENCY * PER_CLIENT)
        interactions(api, note["id"], route["id"])
        assert db.execute("SELECT count(*) FROM community.route_favorite").fetchone()[0] == 1
        try:
            db.execute("""UPDATE community.note SET payload=jsonb_set(payload,'{helpfulBy}',
                '["reader","reader"]'::jsonb) WHERE id=%s""", (note["id"],))
            raise AssertionError("duplicate helpful vote accepted")
        except psycopg.errors.CheckViolation:
            pass
        stop_broker()
        time.sleep(2.2)
        assert len(request(api, PHOTO)) == 99
        assert api("/api/performance")["redisErrors"] > 0
    print("PASS isolation, restart, integrity, duplicate commits, crash recovery, votes, favorites, rate limit, Redis fallback")
    print(json.dumps(results, indent=2))


def main(folder, scenario=check):
    env = {k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG"))}
    env.update(CLIPMIND_PG_PORT=str(free_port()), CLIPMIND_REDIS_PORT=str(free_port()), CLIPMIND_PYTHON=sys.executable)
    stop = database(folder, env, runtime=start.env)
    try:
        with psycopg.connect(host=env["PGHOST"],port=env["PGPORT"],user=env["PGUSER"],
                             password=env["PGPASSWORD"],dbname="postgres",autocommit=True) as db:
            db.execute((ROOT/"worker/schema.sql").read_text(encoding="utf8"))
            if (ROOT/"local/redis.zip").exists():
                shutil.copy2(ROOT/"local/redis.zip",folder/"redis.zip")
            stop_redis = launch_broker(folder, env, start.fetch)
            try:
                scenario(folder,db,env,stop_redis)
            finally:
                stop_redis()
    finally:
        stop()


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT/"local") as tmp:
        main(Path(tmp))
