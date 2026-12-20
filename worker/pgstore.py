"""Durable pgvector search. Each media replacement is one transaction."""

import hashlib
import json
import os
import re
from pathlib import Path

import psycopg
import screen
from engine import lex, load_index

MODEL = "paraphrase-multilingual-MiniLM-L12-v2/avx2:v1"


def connect():
    return psycopg.connect(
        os.getenv("CLIPMIND_DSN", ""),
        connect_timeout=6,
        options="-c statement_timeout=45000",
        autocommit=True,
    )


def read(folder, name):
    return json.loads((folder / name).read_text(encoding="utf8"))


def persist(db, folder):
    key = folder.name
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise ValueError("Invalid media ID")
    digest = hashlib.sha256(MODEL.encode())
    for name in ("index.npz", "input.json", "transcript.json", "frames.json"):
        with (folder / name).open("rb") as file:
            digest.update(hashlib.file_digest(file, "sha256").digest())
    if (folder / "screen.json").exists():
        digest.update((folder / "screen.json").read_bytes())
    fingerprint = digest.hexdigest()
    with db.transaction(), db.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (key,))
        cur.execute(
            """SELECT fingerprint,segment_count=(SELECT count(*) FROM clipmind.segment WHERE media_id=m.id)
                   FROM clipmind.media m WHERE id=%s""",
            (key,),
        )
        if cur.fetchone() == (fingerprint, True):
            return False
        metadata = read(folder, "input.json")
        data = read(folder, "transcript.json")
        ix = load_index(folder)
        size = len(ix["text"])
        if metadata["id"] != key or not size or ix["vectors"].shape != (size, 384):
            raise ValueError("Invalid ClipMind index")
        cur.execute("DELETE FROM clipmind.media WHERE id=%s", (key,))
        cur.execute(
            """INSERT INTO clipmind.media(id,title,duration,language,fingerprint,model,segment_count)
                  VALUES(%s,%s,%s,%s,%s,%s,%s)""",
            (
                key,
                metadata["title"],
                data["duration"],
                data["language"],
                fingerprint,
                MODEL,
                size,
            ),
        )
        with cur.copy("COPY clipmind.subtitle FROM STDIN") as cp:
            for i, row in enumerate(data["segments"]):
                cp.write_row((key, i, row["start"], row["end"], row["text"]))
        with cur.copy("COPY clipmind.frame FROM STDIN") as cp:
            for second in read(folder, "frames.json"):
                cp.write_row((key, second))
        with cur.copy("COPY clipmind.screen FROM STDIN") as cp:
            for t, content, norm in screen.documents(folder):
                cp.write_row((key, t, content, norm))
        with cur.copy("COPY clipmind.segment FROM STDIN") as cp:
            for i, text in enumerate(ix["text"]):
                text = str(text)
                cp.write_row(
                    (
                        key,
                        i,
                        float(ix["starts"][i]),
                        float(ix["ends"][i]),
                        text,
                        sorted(lex(text)),
                        str(ix["vectors"][i].tolist()),
                    )
                )
    return True


def sync(root, models):
    with connect() as db:
        db.execute(
            Path(__file__).with_name("schema.sql").read_text(encoding="utf-8-sig")
        )
        updated = 0
        for f in sorted(root.glob("*/summary.json")):
            if re.fullmatch("[0-9a-f]{64}", f.parent.name) and all(
                (f.parent / n).is_file()
                for n in ("index.npz", "input.json", "transcript.json", "frames.json")
            ):
                updated += persist(db, f.parent)
        stats = db.execute("""SELECT current_setting('server_version'), (SELECT extversion FROM pg_extension WHERE extname='vector'),
              (SELECT count(*) FROM clipmind.media),(SELECT count(*) FROM clipmind.subtitle),
              (SELECT count(*) FROM clipmind.frame),(SELECT count(*) FROM clipmind.segment)""").fetchone()
        print(
            "PostgreSQL %s pgvector %s media=%d subtitles=%d frames=%d vectors=%d"
            % stats,
            "updated=",
            updated,
            flush=True,
        )


def query_db(db, encoder, message):
    docs = []
    needle = screen.normalize(message["query"])
    if message.get("source") != "speech" and needle:
        docs = db.execute(
            """SELECT media_id,at_s,content FROM clipmind.screen
            WHERE media_id=ANY(%s::text[]) AND strpos(normalized,%s)>0
            ORDER BY media_id,at_s""",
            (message["ids"], needle),
        ).fetchall()
    if message.get("source") == "screen":
        return screen.merge(message, [], docs)
    text = message["query"]
    vector = encoder.encode([text])[0]
    words = sorted(lex(text))
    ids = message["ids"]
    # Exact cosine and lexical bonuses are combined before top-K. The cursor
    # retrieves additional rows only when temporal deduplication needs them.
    sql = """SELECT media_id,start_s,end_s,content,
           (1-(embedding <=> %s::vector))
           + 0.14 * (SELECT count(*) FROM unnest(%s::text[]) w WHERE w=ANY(terms)) / %s
           + CASE WHEN strpos(lower(content),lower(%s))>0 THEN 0.08 ELSE 0 END AS score
           FROM clipmind.segment WHERE media_id=ANY(%s::text[])
           ORDER BY score DESC,array_position(%s::text[],media_id),seq"""
    best = []
    with db.transaction(), db.cursor(name="moments") as cur:
        cur.itersize = 64
        cur.execute(
            sql, (str(vector.tolist()), words, max(1, len(words)), text, ids, ids)
        )
        for key, start, end, phrase, score in cur:
            if any(b["id"] == key and abs(b["start"] - start) < 9 for b in best):
                continue
            best.append(
                dict(id=key, start=start, end=end, text=phrase, score=round(score, 5))
            )
            if len(best) >= message["limit"]:
                break
    return screen.merge(message, best, docs)
