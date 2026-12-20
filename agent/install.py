"""Install the optional ClipMind bridge into the current Codex profile."""

from pathlib import Path
import os
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parent
exe = shutil.which("codex")
if not exe:
    sys.exit("找不到 codex 命令，请先安装 Codex CLI。")
if subprocess.run([exe, "mcp", "get", "clipmind"], capture_output=True).returncode == 0:
    sys.exit("已有 clipmind 配置，已保留。请先用 codex mcp get clipmind 核对路径。")
env = root.parent / "local" / "agentenv"
python = env / "Scripts" / "python.exe"
if not python.exists():
    subprocess.run([sys.executable, "-m", "venv", str(env)], check=True)
subprocess.run(
    [str(python), "-m", "pip", "install", "-r", str(root / "requirements.txt")],
    check=True,
)
port = int(os.getenv("CLIPMIND_PORT", "18731"))
subprocess.run(
    [
        exe,
        "mcp",
        "add",
        "clipmind",
        "--env",
        f"CLIPMIND_PORT={port}",
        "--",
        str(python),
        "-X",
        "utf8",
        str(root / "server.py"),
    ],
    check=True,
)
