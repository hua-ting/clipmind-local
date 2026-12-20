"""End-to-end migration test using a disposable PostgreSQL cluster and a temporary library."""
from contextlib import contextmanager
from http.cookiejar import CookieJar
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import os
import subprocess
import socket
import sys
import time
import urllib.request
import urllib.error

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from community_data import migrate
from database import database
import start


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextmanager
def serve(folder, env, *options):
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    cookies = CookieJar()
    client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cookies))

    def api(path, body=None, status=200, verb=None, headers=None):
        url = base + (path if path.startswith("/") else "/api/community/" + path)
        req = urllib.request.Request(url, method=verb, data=json.dumps(body).encode() if body is not None else None,
            headers={"Content-Type": "application/json", "X-ClipMind": "local", **(headers or {})})
        try:
            res = client.open(req, timeout=30)
        except urllib.error.HTTPError as e:
            res = e
        with res:
            raw = res.read()
            assert res.status == status or (status == 200 and res.status == 201), (path, res.status, raw[:300])
            if res.headers.get_content_type() == "text/event-stream":
                return raw.decode()
            return json.loads(raw) if raw else None

    jar = ROOT / "target/clipmind.jar"
    log = folder / "web.log"
    with log.open("wb") as out:
        proc = subprocess.Popen([start.find_java(), "-Duser.timezone=GMT", "-Xmx256m", "-jar", jar, "--server.port="+str(port),
            "--clipmind.moderator=owner", "--clipmind.data="+str(folder/"library"), *options], cwd=folder,
            stdout=out, stderr=subprocess.STDOUT, env=env)
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError(log.read_text(errors="replace")[-2500:])
                try:
                    api("session")
                    break
                except (OSError, urllib.error.URLError):
                    time.sleep(.4)
            else:
                raise TimeoutError("server not ready")
            api.base = base
            api.cookies = lambda: "; ".join(f"{c.name}={c.value}" for c in cookies)
            yield api
        finally:
            if proc.poll() is None:
                proc.terminate()
            proc.wait(timeout=15)
            # The encoder inherits the test log handle until stdin EOF reaches Python.
            if os.name=="nt" and (folder/"worker").is_dir():
                time.sleep(2)


def check(folder):
    env = {k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG"))}
    env.update(CLIPMIND_PG_PORT=str(free_port()), CLIPMIND_QUEUE="local", CLIPMIND_STORE="files")
    login = {"username":"owner","password":"testing_123456"}
    draft = {"title":"窗边摄影", "summary":"光线方向", "chapters":[{"name":"背景","note":"将杯子移到窗边"}]}
    with serve(folder, env) as api:
        api("hub/save", {}, 401)
        api("session/register", login)
        api("recommendations", dict(title="摄影", creator="创作者", category="摄影剪辑",
            reason="练习构图", url="https://example.org/course", confirmedFree=True,
            difficulty="零基础", audience="新手", advice="先尝试侧光"))
        api("notes/photo", {"chapter":0, "summary":"使用侧光拍摄"})
        route = api("learning-routes", dict(title="入门", category="摄影剪辑", shared=True,
            description="第一门课", steps=[{"kind":"course","id":"photo"}]))
        api("progress", dict(username="owner", courses={}, recommendations={},
            bookmarks={"photo":{"saved":True,"updated":1700000000000}}))
        pack = api("hub/save", dict(username="owner", course="photo", draft=draft, content=draft,
            confirmed=True, publish=True))
        api("session/register", dict(login,username="reader"))
        api("learning-routes/"+route["id"]+"/saved", dict(username="reader",saved=True),verb="PUT")
        api("hub/joined", dict(username="reader",active=True,**pack))
        api("hub/signal",dict(username="reader",key="photo/1",exercise=True,passed=True))
        api("hub/moderate",dict(username="reader",active=True,**pack),403)
        api("hub/rate", dict(username="reader",version=1,clarity=5,accuracy=4,practice=3,**pack))
        api("hub/suggest", dict(username="reader",version=1,kind="补充",text="仅作者可读",signed=False,**pack))
    original = {f.name:f.read_bytes() for f in folder.glob("community-*.json")}
    assert len(original)==7
    env["CLIPMIND_STORE"]="postgres"
    stop = database(folder, env, runtime=start.env)
    try:
        import psycopg
        with psycopg.connect(host=env["PGHOST"],port=env["PGPORT"],user=env["PGUSER"],
                             password=env["PGPASSWORD"],dbname="postgres",autocommit=True) as db:
            broken = folder/"community-learning-hub.json"
            broken.write_text('{"packs":[]}')
            try:
                migrate(folder,env,jar=ROOT/"target/clipmind.jar")
                raise AssertionError("invalid import accepted")
            except subprocess.CalledProcessError:
                assert db.execute("SELECT to_regclass('community.account')").fetchone()[0] is None
            broken.write_bytes(original[broken.name])
            migrate(folder,env,folder/"snapshot",jar=ROOT/"target/clipmind.jar")
            assert db.execute("SELECT count(*) FROM community.catalog").fetchone()[0]==1+len(json.loads((ROOT/"web/catalog.json").read_text(encoding="utf8")))
            def course_versions():
                return dict(db.execute("SELECT id,xmin::text FROM community.course").fetchall())
            versions=course_versions()
            db.execute("UPDATE community.course SET title='outdated' WHERE id='photo'")
            for file, contents in original.items():
                assert json.loads(contents)==json.loads((folder/"snapshot"/file).read_bytes()),file
            with serve(folder,env) as api:
                refreshed=course_versions()
                assert {i for i in refreshed if versions[i]!=refreshed[i]}=={"photo"}
                assert db.execute("SELECT title=content->>'title' FROM community.course WHERE id='photo'").fetchone()[0]
                assert "/api/community/hub" in api("/v3/api-docs")["paths"]
                api("session/login",login)
                assert api("progress")["bookmarks"]["photo"]["saved"]
                assert api("hub/history/"+pack["id"])[0]["title"]==draft["title"]
                api("hub/profile",dict(username="owner",published=True,bio="数据库中的简介"))
                assert api("hub")["moderator"]
                metrics=api("admin")["data"]["insights"]
                assert metrics["registered"]==2 and metrics["started"]==1 and metrics["practice"]["photo/1"]==[1,1]
                api("admin",dict(username="owner",type="experiment",id="discovery",value=True),204)
                api("session/register",dict(login,username="participant"))
                variant=api("hub")["group"]
                assert variant in ("A","B")
                api("session/login",login)
                assert api("recommendations")[0]["advice"]=="先尝试侧光"
                first=api("hub")["packs"][0]
                assert first["quality"]["clarity"]==5 and "ratings" not in first
                feedback=first["suggestions"]["reader"]
                api("hub/save", dict(username="owner", revision=first["revision"], draft=draft, content=draft,
                    confirmed=True, publish=True, accept=[dict(name="reader",at=feedback["at"])],**pack))
                api("admin",dict(username="owner",type="feature",id="photo",value=True),204)
                assert "photo" in api("hub")["featured"]
                api("session/logout",{},204)
                api("hub/profile",{},401)
            with serve(folder,env) as api:
                assert api("hub/profile/owner")["profile"]["bio"]=="数据库中的简介"
                assert not api("hub")["moderator"]
                published=api("hub")["packs"][0]
                assert published["quality"]["count"]==0
                assert published["content"]["contributions"]==[{"kind":"补充"}]
                assert "reader" not in str(published) and "仅作者可读" not in str(published)
                print("PASS community guide, rating reset, anonymous credit and private feedback across migration and restart")
                assert api("notes/photo")
                assert "photo" in api("hub")["featured"]
                api("session/login",dict(login,username="participant"))
                assert api("hub")["group"]==variant
                api("session/login",login)
                assert api("admin")["data"]["insights"]["groups"][variant]==[1,0]
                print("PASS registration cohort, exercise signals and A/B persistence")
                assert api("admin")["data"]["settings"]["log"][-1]["target"]=="photo"
            assert course_versions()==refreshed
            print("PASS unchanged restart rewrote 0 of",len(refreshed),"courses, changed entry refreshed")
            migrate(folder,env,folder/"after",jar=ROOT/"target/clipmind.jar")
            assert json.loads((folder/"after/community-governance.json").read_bytes())["feature"]["photo"]
            assert all((folder/f).read_bytes()==v for f,v in original.items())
            print("PASS atomic rollback, seven-file migration, snapshot, account, role, API docs, restart, originals unchanged")
    finally:
        stop()


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT/"local") as tmp:
        check(Path(tmp))
