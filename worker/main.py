"""ClipMind local worker. One-shot ingest or persistent JSON-lines query process."""

import json
import os

POSTGRES = os.getenv("CLIPMIND_STORE") == "postgres"
if POSTGRES:
    import pgstore
import sys
import time
import traceback
from pathlib import Path

import screen
from engine import Encoder, asr, audio, build, frames, load_index, save, search


def read(file):
    return json.loads(file.read_text(encoding="utf-8"))


def ingest(folder, models):
    clip = folder / read(folder / "input.json")["file"]
    transcript = folder / "transcript.json"
    images = folder / "frames.json"
    metrics = folder / "timing.json"
    times = read(metrics) if metrics.exists() else {}

    def step(name, fn):
        t = time.perf_counter()
        value = fn()
        times[name] = round(time.perf_counter() - t, 3)
        save(metrics, times)
        return value

    if not transcript.exists():
        print("AUDIO 0", flush=True)
        wav = folder / "audio.wav"
        if not wav.exists():
            step("audio", lambda: audio(clip, folder).replace(wav))
        print("ASR 0", flush=True)
        data = step("asr", lambda: asr(wav, models))
        save(transcript, data)
    else:
        data = read(transcript)
    (folder / "audio.wav").unlink(missing_ok=True)
    if not data["segments"]:
        raise ValueError("No speech was detected")
    print("FRAMES 0", flush=True)
    if not images.exists():
        save(images, step("frames", lambda: frames(clip, folder)))
    seconds = read(images)
    print("INDEX 0", flush=True)
    if not (folder / "index.npz").exists():
        step("embedding", lambda: build(folder, Encoder(models)))
    save(
        folder / "summary.json",
        dict(
            duration=data["duration"],
            language=data["language"],
            count=len(data["segments"]),
            frames=seconds,
            timing=times,
        ),
    )
    if POSTGRES:
        with pgstore.connect() as db:
            pgstore.persist(db, folder)
    print("OCR 0", flush=True)
    screen.analyze(folder, lambda line: print(line, flush=True))
    if POSTGRES:
        with pgstore.connect() as db:
            pgstore.persist(db, folder)
    print("DONE 100", flush=True)


def serve(root, models):
    encoder = Encoder(models)
    cache = {}
    vectors = {}
    db = None
    for line in sys.stdin:
        try:
            message = json.loads(line)
            if "passages" in message:
                texts = message["passages"]
                missing = list(dict.fromkeys(t for t in texts if t not in vectors))
                if missing:
                    vectors.update(zip(missing, encoder.encode(missing)))
                query = encoder.encode([message["query"]])[0]
                scores = [float(vectors[t] @ query) for t in texts]
                while len(vectors) > 1024:
                    del vectors[next(iter(vectors))]
                print(json.dumps(scores), flush=True)
                continue
            if POSTGRES:
                if db is None or db.closed:
                    db = pgstore.connect()
                result = pgstore.query_db(db, encoder, message)
                print(json.dumps(result, ensure_ascii=False), flush=True)
                continue
            docs = []
            needle = screen.normalize(message["query"])
            if message.get("source") != "speech" and needle:
                for key in message["ids"]:
                    docs.extend(
                        (key, t, c)
                        for t, c, n in screen.documents(root / key)
                        if needle in n
                    )
            active = {}
            for key in message["ids"]:
                path = root / key / "index.npz"
                if key not in cache or cache[key][0] != path.stat().st_mtime_ns:
                    cache[key] = (path.stat().st_mtime_ns, load_index(root / key))
                active[key] = cache[key][1]
            speech = (
                []
                if message.get("source") == "screen"
                else search(active, encoder, message["query"], message["limit"])
            )
            result = screen.merge(message, speech, docs)
            print(json.dumps(result, ensure_ascii=False), flush=True)
        except Exception:
            traceback.print_exc(file=sys.stderr)
            print("null", flush=True)


if __name__ == "__main__":
    mode, root, models = sys.argv[1:]
    if mode == "sync" and POSTGRES:
        pgstore.sync(Path(root), Path(models))
    else:
        {"ingest": ingest, "serve": serve}[mode](Path(root), Path(models))
