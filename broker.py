"""Private, disposable Streams broker. PostgreSQL owns all durable work."""

import os
import secrets
import subprocess
import threading
import zipfile

VERSION = "8.12.2"
BUNDLE = f"Redis-{VERSION}-Windows-x64-msys2"
SHA = "885bbe7c561448d65b7330a74b173a215a9003ef6299eaf765d6e0f9f775c16a"


def launch_broker(state, env, fetch):
    if env["CLIPMIND_STORE"] == "files" or env.get("CLIPMIND_QUEUE") == "local":
        return lambda: None
    if env.get("CLIPMIND_DSN") and not env.get("CLIPMIND_JDBC_URL"):
        raise RuntimeError(
            "外部数据库需同时配置 CLIPMIND_JDBC_URL、PGUSER、PGPASSWORD，或指定 CLIPMIND_QUEUE=local"
        )
    env["CLIPMIND_QUEUE"] = "streams"
    if env.get("CLIPMIND_REDIS_HOST"):
        return lambda: None
    if os.name != "nt":
        raise RuntimeError("请配置 CLIPMIND_REDIS_HOST 或指定 CLIPMIND_QUEUE=local")
    fetch(
        dict(
            path="redis.zip",
            url=f"https://github.com/redis-windows/redis-windows/releases/download/{VERSION}/{BUNDLE}.zip",
            sha256=SHA,
        ),
        state / "redis.zip",
    )
    dest = state / "redis-bin"
    with zipfile.ZipFile(state / "redis.zip") as z:
        for item in z.infolist():
            if item.filename.endswith((".dll", "/redis-server.exe")):
                z.extract(item, dest)
    port = int(env.get("CLIPMIND_REDIS_PORT", "18751"))
    env["CLIPMIND_REDIS_HOST"] = "127.0.0.1"
    env["CLIPMIND_REDIS_PORT"] = str(port)
    token = env["CLIPMIND_REDIS_PASSWORD"] = secrets.token_hex(32)
    config = f'bind 127.0.0.1\nport {port}\nrequirepass {token}\nsave ""\nappendonly no\nloglevel warning\n'
    closing = threading.Event()

    def start():
        with (state / "broker.log").open("ab") as log:
            p = subprocess.Popen(
                [dest / BUNDLE / "redis-server.exe", "-"],
                cwd=dest / BUNDLE,
                stdin=subprocess.PIPE,
                stdout=log,
                stderr=log,
            )
        p.stdin.write(config.encode("ascii"))
        p.stdin.close()
        if closing.wait(0.45) or p.poll() is not None:
            if p.poll() is None:
                p.terminate()
            raise RuntimeError(f"Redis 未启动，请检查端口 {port} 和 broker.log")
        return p

    proc = start()

    def watch():
        nonlocal proc
        while not closing.wait(1):
            if proc.poll() is not None:
                try:
                    proc = start()
                except (OSError, RuntimeError):
                    if closing.wait(3):
                        return

    thread = threading.Thread(target=watch, daemon=True)
    thread.start()

    def stop():
        closing.set()
        thread.join(5)
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)

    return stop
