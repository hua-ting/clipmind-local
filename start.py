"""First-run installer and local launcher. No system-wide changes."""

import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
workspace = ROOT.parent.parent / "work"
state = (
    workspace if (workspace / "clipmind-runtime.marker").exists() else ROOT / "local"
)
state = Path(os.environ.get("CLIPMIND_HOME", state)).resolve()
env = state / "runtime"
py = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
port = int(os.getenv("CLIPMIND_PORT", "18731"))
url = f"http://127.0.0.1:{port}"


def find_java():
    binary = "java.exe" if os.name == "nt" else "java"
    paths = [Path(os.environ.get("JAVA_HOME", ROOT)) / "bin" / binary]
    paths.extend((Path.home() / ".jdks").glob("*/bin/" + binary))
    if shutil.which("java"):
        paths.append(Path(shutil.which("java")))
    for p in paths:
        if p.is_file():
            version = subprocess.run([p, "-version"], capture_output=True).stderr
            m = re.search(rb'version "(\d+)', version)
            if m and int(m.group(1)) >= 21:
                return p
    raise RuntimeError("请安装 JDK 21 并设置 JAVA_HOME。")


def digest(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def fetch(item, destination=None):
    file = destination or state / "models" / item["path"]
    if file.exists() and digest(file) == item["sha256"]:
        return
    file.parent.mkdir(exist_ok=True, parents=True)
    tmp = file.with_suffix(".part")
    print("获取模型文件", item["path"], flush=True)
    for attempt in range(3):
        try:
            with (
                urllib.request.urlopen(item["url"], timeout=100) as data,
                tmp.open("wb") as dest,
            ):
                shutil.copyfileobj(data, dest, 512 * 1024)
            if digest(tmp) != item["sha256"]:
                raise RuntimeError("模型校验失败 " + str(file))
            tmp.replace(file)
            return
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2)


def setup():
    state.mkdir(exist_ok=True, parents=True)
    if not py.exists():
        subprocess.run([sys.executable, "-m", "venv", env], check=True)
    requirements = ROOT / "worker/requirements.txt"
    marker = env / ".requirements"
    if not marker.exists() or marker.read_text() != digest(requirements):
        subprocess.run(
            [py, "-m", "pip", "install", "--only-binary=:all:", "-r", requirements],
            check=True,
        )
        marker.write_text(digest(requirements))
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        list(pool.map(fetch, json.loads((ROOT / "worker/models.json").read_text())))


def ready():
    try:
        with urllib.request.urlopen(url + "/api/media", timeout=1) as r:
            return isinstance(json.load(r), list)
    except Exception:
        return False


def application_jar(root):
    candidates = [root / "target/clipmind.jar", root / "clipmind.jar"]
    existing = [p for p in candidates if p.is_file()]
    if not existing:
        raise RuntimeError("请在项目目录用 JDK 21 执行 mvn package")
    return max(existing, key=lambda p: p.stat().st_mtime_ns)


def launch():
    browser = "--no-browser" not in sys.argv
    if ready():
        print("ClipMind 已启动", url)
        if browser:
            webbrowser.open(url)
        return
    java = find_java()
    setup()
    jar = application_jar(ROOT)
    options = {
        **os.environ,
        "CLIPMIND_PYTHON": str(py),
        "CLIPMIND_MODELS": str(state / "models"),
        "CLIPMIND_DATA": str(state / "library"),
    }
    print("本地数据目录", state / "library", flush=True)
    from database import database

    stop = database(state, options)
    try:
        if options["CLIPMIND_STORE"] == "postgres":
            subprocess.run(
                [
                    py,
                    "-X",
                    "utf8",
                    "worker/main.py",
                    "sync",
                    state / "library",
                    state / "models",
                ],
                env=options,
                cwd=ROOT,
                check=True,
            )
        options["SERVER_PORT"] = str(port)
        from broker import launch_broker

        stop_broker = launch_broker(state, options, fetch)
        try:
            serve(java, jar, options, browser)
        finally:
            stop_broker()
    finally:
        stop()


def serve(java, jar, options, browser):
    proc = subprocess.Popen([java, "-Duser.timezone=GMT", "-Xmx320m", "-jar", jar], env=options, cwd=ROOT)
    try:
        for _ in range(60):
            if proc.poll() is not None:
                raise RuntimeError("服务没有启动，请检查端口和日志。")
            if ready():
                print("ClipMind", url, "按 Ctrl+C 停止服务。", flush=True)
                if browser:
                    webbrowser.open(url)
                break
            time.sleep(0.5)
        proc.wait()
    except KeyboardInterrupt:
        proc.terminate()
        proc.wait()


if __name__ == "__main__":
    launch()
