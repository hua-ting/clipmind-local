import json
import time
import unicodedata
from pathlib import Path

from engine import save


def normalize(text):
    return "".join(
        c
        for c in unicodedata.normalize("NFKC", text).casefold()
        if c.isalnum() or c == "_"
    )


def candidates(folder, seconds):
    # Prefer frames containing persistent, high contrast local edges. Keep the
    # first and last frames and cover time evenly when a long recording is busy.
    import cv2
    import numpy as np

    prev = None
    scored = []
    for i, t in enumerate(seconds):
        p = folder / "frames" / f"{t}.jpg"
        a = cv2.imdecode(np.fromfile(p, dtype=np.uint8), 0)
        if a is None:
            raise ValueError(f"Missing frame at {t}")
        edges = cv2.Canny(a, 65, 160)
        if prev is None:
            score = 1
        else:
            diff = cv2.absdiff(edges, prev)
            score = (
                float(cv2.resize(diff, (16, 12), interpolation=cv2.INTER_AREA).max())
                / 255
            )
        prev = edges
        scored.append((score, t))
    if len(scored) <= 90:
        return seconds
    # Bucket selection avoids spending the entire budget on a single scene.
    keep = {seconds[0], seconds[-1]}
    for i in range(0, len(scored), 3):
        keep.add(max(scored[i : i + 3])[1])
    return sorted(keep)


def analyze(folder, report=print):
    start = time.perf_counter()
    seconds = json.loads((folder / "frames.json").read_text(encoding="utf8"))
    target = folder / "screen.json"
    if target.exists():
        return
    rows = []
    if seconds:
        import cv2
        import numpy as np
        from rapidocr_onnxruntime import RapidOCR

        cv2.setNumThreads(1)
        ocr = RapidOCR(intra_op_num_threads=3, inter_op_num_threads=1)
        checkpoint = folder / "ocr-partial"
        checkpoint.mkdir(exist_ok=True)
        times = candidates(folder, seconds)
        for i, t in enumerate(times):
            part = checkpoint / f"{t}.json"
            if not part.exists():
                im = cv2.imdecode(
                    np.fromfile(folder / "frames" / f"{t}.jpg", dtype=np.uint8), 1
                )
                height, width = im.shape[:2]
                # Enlarge small type in 360p capture before recognition.
                scale = 960 / width
                image = cv2.resize(
                    im, (960, round(scale * height)), interpolation=cv2.INTER_CUBIC
                )
                hits, _ = ocr(image, use_cls=False)
                lines = []
                for box, text, conf in hits or []:
                    text = text.strip()
                    if not text or conf < 0.52 or (text.isdigit() and len(text) < 3):
                        continue
                    x, y = zip(*box)
                    lines.append(
                        dict(
                            text=text,
                            confidence=round(float(conf), 3),
                            rect=[
                                round(float(v), 4)
                                for v in (
                                    min(x) / 960,
                                    min(y) / image.shape[0],
                                    (max(x) - min(x)) / 960,
                                    (max(y) - min(y)) / image.shape[0],
                                )
                            ],
                        )
                    )
                save(part, dict(at=t, lines=lines))
            rows.append(json.loads(part.read_text(encoding="utf8")))
            report("OCR " + str(int((i + 1) * 100 / len(times))))
    save(
        target,
        dict(
            version=1,
            total=len(seconds),
            seconds=round(time.perf_counter() - start, 3),
            rows=rows,
        ),
    )


if __name__ == "__main__":
    import sys

    analyze(Path(sys.argv[1]))


def documents(folder):
    path = folder / "screen.json"
    if not path.exists():
        return
    for row in json.loads(path.read_text(encoding="utf8"))["rows"]:
        content = "\n".join(line["text"] for line in row["lines"])
        if normalize(content):
            yield row["at"], content, normalize(content)


def merge(message, speech, docs):
    """Exact OCR phrase lookup. Never present semantic guesses as visual evidence."""
    for h in speech:
        h["source"] = "speech"
    if message.get("source") == "speech":
        return speech
    needle = normalize(message["query"])
    visual = []
    previous = {}
    if needle:
        for key, t, content in docs:
            lines = [s for s in content.splitlines() if needle in normalize(s)]
            if not lines:
                continue
            line = min(lines, key=len)
            signature = (key, normalize(line))
            last = previous.get(signature, -100)
            previous[signature] = t
            if t - last < 40:
                continue
            score = 0.92 + 0.25 * len(needle) / len(normalize(line))
            visual.append(
                dict(
                    id=key,
                    start=t,
                    end=t,
                    text=line,
                    source="screen",
                    score=round(score, 5),
                )
            )
    ranked = sorted(speech + visual, key=lambda a: -a["score"])
    return ranked[: message["limit"]]
