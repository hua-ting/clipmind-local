"""Offline community database import / JSON snapshot export for a stopped instance."""
from pathlib import Path
import argparse
import os
import subprocess
import start
from database import database


def migrate(state, options, output=None, *, jar=None):
    jar = jar or start.ROOT / "clipmind.jar"
    if not jar.exists():
        jar = start.ROOT / "target/clipmind.jar"
    command = [start.find_java(), "-Duser.timezone=GMT", "-Dloader.main=com.clipmind.storage.CommunityStore",
               "-cp", jar, "org.springframework.boot.loader.launch.PropertiesLauncher",
               state / "library"]
    if output is not None:
        command.append(output)
    subprocess.run(command, env=options, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="New private directory for community JSON files")
    args = parser.parse_args()
    if start.ready() or (start.state / "postgres/postmaster.pid").exists():
        parser.error("Stop the local instance before importing or exporting")
    options = dict(os.environ, CLIPMIND_STORE="postgres")
    stop = database(start.state, options)
    try:
        migrate(start.state, options, args.export)
    finally:
        stop()
