"""Isolated PostgreSQL instance for the local Windows launcher."""

from pathlib import Path
import os
import secrets
import subprocess


def database(state, env, *, runtime=None):
    if env.get("CLIPMIND_STORE") == "files":
        return lambda: None
    env["CLIPMIND_STORE"] = "postgres"
    if env.get("CLIPMIND_DSN"):
        return lambda: None
    bindir = (runtime or state / "runtime") / "Lib/site-packages/pgserver/pginstall/bin"
    data = state / "postgres"
    password = state / "pg-password"
    port = int(env.get("CLIPMIND_PG_PORT", "18741"))

    def run(tool, *args, check=True):
        return subprocess.run(
            [bindir / (tool + ".exe"), "-D", "postgres", *args],
            cwd=state,
            check=check,
            stdin=subprocess.DEVNULL,
        )

    if not (data / "PG_VERSION").exists():
        if not password.exists():
            with password.open("x", encoding="ascii") as f:
                f.write(secrets.token_hex(32))
        args = [
            "-D",
            "postgres",
            "-U",
            "clipmind",
            "-E",
            "UTF8",
            "--locale=C",
            "-A",
            "scram-sha-256",
            "--pwfile=pg-password",
        ]
        if str(state).isascii():
            subprocess.run([bindir / "initdb.exe", *args], cwd=state, check=True)
        else:
            # Windows initdb embeds paths in UTF-8 bootstrap SQL. Use a temporary ASCII alias.
            drive = next(d + ":" for d in "ZYXWVUTSRQP" if not Path(d + ":/").exists())
            subprocess.run(["subst", drive, state], check=True)
            try:
                alias = Path(drive + "/")
                subprocess.run(
                    [alias / bindir.relative_to(state) / "initdb.exe", *args],
                    cwd=alias,
                    check=True,
                )
            finally:
                subprocess.run(["subst", drive, "/d"], check=True)
    env.update(
        PGHOST="127.0.0.1",
        PGPORT=str(port),
        PGUSER="clipmind",
        PGDATABASE="postgres",
        PGPASSWORD=password.read_text(encoding="ascii").strip(),
    )
    if (
        not (data / "postmaster.pid").exists()
        or run("pg_ctl", "status", check=False).returncode
    ):
        run(
            "pg_ctl",
            "-l",
            "postgres.log",
            "-o",
            f"-h 127.0.0.1 -p {port} -c shared_buffers=48MB",
            "-w",
            "start",
        )
    return lambda: run("pg_ctl", "-m", "fast", "-w", "stop", check=False)
