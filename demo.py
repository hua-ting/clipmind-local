"""Run a disposable, loopback-only ClipMind learning demo with sample data."""
import argparse
import os
from pathlib import Path
import secrets
import subprocess
from tempfile import TemporaryDirectory
import time
import webbrowser

from evaluation.check_community_db import ROOT, serve


def seed(api):
    api("session/register", dict(username="owner", password=secrets.token_urlsafe(18)))
    api("notes/photo", dict(chapter=0, summary="把纸放在背光面，慢慢靠近杯子。留一点阴影，杯身才有立体感。"))
    route = api("learning-routes", dict(
        title="窗边的第一组照片", category="摄影剪辑", shared=True, listed=True,
        description="从光线到人像，再试试天黑之后的城市。每一站都能用手机完成。",
        steps=[dict(kind="course", id=i) for i in ("photo", "portrait", "nightshot")]))
    draft = dict(title="一张白纸的补光实验", summary="观察光比，只改变一个条件。",
                 chapters=[dict(name="找到阴影", note="让光线从左侧照过来，锁定曝光。"),
                           dict(name="对照两次拍摄", note="把白纸放在右侧重新拍照，比较杯柄下的阴影。")])
    pack = api("hub/save", dict(username="owner", course="photo", confirmed=True,
                                publish=True, draft=draft, content=draft))
    work = api("hub/work", dict(
        username="owner", published=True, title="清晨，咖啡和一张白纸",
        text="光线从左侧照进来。第二张把纸竖在杯子右边，杯柄下的阴影变浅了。", course="photo"))
    api("hub/work", dict(username="owner", **work, published=True, gallery=True))

    user = "reader"
    api("session/register", dict(username=user, password="clipmind-demo"))
    api("learning-routes/"+route["id"]+"/saved", dict(username=user, saved=True), verb="PUT")
    api("hub/joined", dict(username=user, active=True, **pack))
    now = int(time.time()*1000)
    api("progress", dict(
        username=user, recommendations={},
        courses={key: dict(done=list(range(count)), passed=count == 3, current=count, updated=now-i)
                 for i, (key, count) in enumerate([("photo", 1), ("sheet", 2), ("english", 3), ("read", 3)])},
        bookmarks={"photo": dict(saved=True, updated=now)},
        reviews={"photo/0": dict(active=True, stage=0, due=now, updated=now)}))
    api("session/logout", {}, status=204)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--check", action="store_true", help="Exercise the demo in Chrome and quit")
    parser.add_argument("--record", action="store_true", help="Record the same journey using FFmpeg")
    args = parser.parse_args()
    if not (ROOT/"target/clipmind.jar").is_file():
        parser.error("请先按 README 构建前端与 target/clipmind.jar。")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("CLIPMIND_", "PG", "SPRING_", "SERVER_"))}
    env.update(CLIPMIND_QUEUE="local", CLIPMIND_STORE="files")
    with TemporaryDirectory(prefix="clipmind-demo-") as temp:
        with serve(Path(temp), env, "--server.address=127.0.0.1", "--clipmind.learning-only=true",
                   "--server.servlet.session.cookie.name=CLIPMINDDEMO") as api:
            seed(api)
            api("/api/media", status=401)
            print("ClipMind 本机演示", api.base+"/#discover", "学习账号 reader / clipmind-demo", flush=True)
            if args.check or args.record:
                subprocess.run(["node", "demo.mjs", api.base, *(["--record"] if args.record else [])],
                               cwd=ROOT/"web", env=env, check=True)
                return
            if not args.no_browser:
                webbrowser.open(api.base+"/#discover")
            print("Ctrl+C 退出后清理本次服务端数据。请仅使用示例资料。", flush=True)
            while True:
                time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
