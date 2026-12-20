"""Exercise a synthetic media import against the running instance. Always roll back."""

from pathlib import Path
import json
import os
import secrets
import sys
import tempfile

import numpy as np

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root), str(root / "worker")]
from start import state
from pgstore import connect, persist, query_db
from psycopg.errors import UniqueViolation


class Fixture:
    def encode(self, texts):
        return np.eye(1, 384, dtype=np.float32)


def test_store():
    if not os.getenv("CLIPMIND_DSN"):
        os.environ.update(
            PGHOST="127.0.0.1",
            PGPORT=os.getenv("CLIPMIND_PG_PORT", "18741"),
            PGUSER="clipmind",
            PGDATABASE="postgres",
            PGPASSWORD=(state / "pg-password").read_text().strip(),
        )
    key = secrets.token_hex(32)
    with tempfile.TemporaryDirectory() as tmp, connect() as db:
        folder = Path(tmp) / key
        folder.mkdir()

        def write(name, data):
            (folder / name).write_text(json.dumps(data), encoding="utf8")

        write("input.json", dict(id=key, title="验证"))
        write(
            "transcript.json",
            dict(
                duration=12,
                language="zh",
                segments=[dict(start=3, end=5, text="向量测试")],
            ),
        )
        write("frames.json", [3])
        np.savez(
            folder / "index.npz",
            vectors=Fixture().encode([]),
            text=["向量测试"],
            starts=[3],
            ends=[5],
        )
        with db.transaction(force_rollback=True):
            assert persist(db, folder)
            assert not persist(db, folder)
            write("frames.json", [3, 3])
            try:
                persist(db, folder)
                raise AssertionError("duplicate timestamps should fail")
            except UniqueViolation:
                pass
            (folder / "index.npz").unlink()
            hits = query_db(db, Fixture(), dict(query="向量测试", ids=[key], limit=1))
            assert hits[0]["start"] == 3 and hits[0]["id"] == key
            assert db.execute(
                "SELECT count(*) FROM clipmind.frame WHERE media_id=%s", (key,)
            ).fetchone() == (1,)
        assert db.execute(
            "SELECT count(*) FROM clipmind.media WHERE id=%s", (key,)
        ).fetchone() == (0,)
    print(
        "PASS: import, idempotence, failed replacement rollback, database-only query, fixture cleanup"
    )


if __name__ == "__main__":
    test_store()
