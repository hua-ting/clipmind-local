"""Local, resumable media pipeline. Each stage commits an atomic JSON file."""

import json
import subprocess
from pathlib import Path

import imageio_ffmpeg
import numpy as np


def save(path, data):
    path = Path(path)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    tmp.replace(path)


def ff(*args):
    return [
        imageio_ffmpeg.get_ffmpeg_exe(),
        "-hide_banner",
        "-nostdin",
        "-loglevel",
        "error",
        "-threads",
        "3",
        *map(str, args),
    ]


def audio(file, folder):
    out = folder / "speech.wav"
    subprocess.run(
        ff(
            "-y",
            "-i",
            file,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "pcm_s16le",
            out,
        ),
        check=True,
    )
    return out


def asr(wav, models, language=None):
    from faster_whisper import WhisperModel

    model = WhisperModel(
        str(models / "asr"),
        device="cpu",
        cpu_threads=4,
        compute_type="int8",
        local_files_only=True,
    )
    import wave

    with wave.open(str(wav), "rb") as stream:
        samples = (
            np.frombuffer(stream.readframes(stream.getnframes()), dtype="<i2").astype(
                np.float32
            )
            / 32768.0
        )
    segments, info = model.transcribe(
        samples,
        language=language,
        beam_size=1,
        condition_on_previous_text=False,
        vad_filter=True,
    )
    if info.language == "zh" and (models / "zh/model.int8.onnx").exists():
        from chinese import recognize

        return recognize(samples, models)
    rows = []
    last = -1
    for seg in segments:
        if seg.text.strip():
            rows.append(
                dict(
                    start=round(seg.start, 2),
                    end=round(seg.end, 2),
                    text=seg.text.strip(),
                )
            )
        value = int(seg.end / max(1, info.duration) * 100)
        if value > last:
            print("ASR", value, flush=True)
            last = value
    return dict(duration=round(info.duration, 2), language=info.language, segments=rows)


class Encoder:
    def __init__(self, models):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        directory = models / "embed"
        self.tok = Tokenizer.from_file(str(directory / "tokenizer.json"))
        self.tok.enable_padding(pad_id=1, pad_token="<pad>")
        self.tok.enable_truncation(max_length=128)
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 3
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(directory / "model_quint8_avx2.onnx"),
            opts,
            providers=["CPUExecutionProvider"],
        )

    def encode(self, texts):
        batches = []
        for i in range(0, len(texts), 16):
            tokens = self.tok.encode_batch(texts[i : i + 16])
            ids = np.array([t.ids for t in tokens], dtype=np.int64)
            mask = np.array([t.attention_mask for t in tokens], dtype=np.int64)
            hidden = self.session.run(
                None,
                dict(
                    input_ids=ids,
                    attention_mask=mask,
                    token_type_ids=np.zeros_like(ids),
                ),
            )[0]
            vec = (hidden * mask[:, :, None]).sum(axis=1)
            vec /= np.maximum(1.0e-9, np.linalg.norm(vec, axis=1, keepdims=True))
            batches.append(vec.astype(np.float32))
        return np.vstack(batches) if batches else np.empty((0, 384), dtype="float32")


def frames(file, folder):
    import av
    from PIL import Image

    with av.open(str(file)) as src:
        if not any(
            not (s.disposition & av.stream.Disposition.attached_pic)
            for s in src.streams.video
        ):
            return []
    dest = folder / "frames"
    dest.mkdir(exist_ok=True)
    width, height = 640, 360
    command = ff(
        "-i",
        file,
        "-map",
        "0:V:0",
        "-an",
        "-vf",
        "fps=1:start_time=0:round=up,scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "pipe:1",
    )
    times = []
    last = None
    prev = None
    idx = 0
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        try:
            while True:
                data = proc.stdout.read(width * height * 3)
                if not data:
                    break
                if len(data) != width * height * 3:
                    raise RuntimeError("Incomplete RGB frame")
                image = Image.frombytes("RGB", (width, height), data)
                gray = np.asarray(image.convert("L").resize((320, 180)), dtype=np.int16)
                if prev is not None:
                    now = idx - 1
                    emit = last is None
                    if last is not None and now - times[-1] >= 6:
                        # Compare blocks of persistent change and ignore fleeting motion.
                        diff = (abs(prev - last) > 30) & (abs(gray - prev) < 11)
                        strongest = diff.reshape(18, 10, 16, 20).sum(axis=(1, 3)).max()
                        emit = strongest >= 23 or now - times[-1] >= 20
                    if emit:
                        previous_image.save(dest / f"{now}.jpg", quality=86)
                        last = prev
                        times.append(now)
                previous_image = image
                prev = gray
                idx += 1
            if idx and (not times or idx - 1 - times[-1] >= 3):
                previous_image.save(dest / f"{idx - 1}.jpg", quality=86)
                times.append(idx - 1)
        except BaseException:
            proc.kill()
            raise
    if proc.returncode:
        raise RuntimeError("Could not sample video")
    return times


import re


def lex(text):
    return set(re.findall(r"[a-z0-9_]+|[\u4e00-\u9fff]", text.casefold()))


def build(folder, encoder):
    rows = json.loads((folder / "transcript.json").read_text(encoding="utf-8"))[
        "segments"
    ]
    pairs = []
    for i, s in enumerate(rows):
        pairs.append((i, i + 1))
        j = i + 1
        while (
            j < min(len(rows), i + 4)
            and rows[j]["start"] - rows[j - 1]["end"] < 3
            and rows[j]["end"] - s["start"] <= 12
        ):
            j += 1
        if j > i + 2:
            pairs.append((i, i + 2))
        if j > i + 1:
            pairs.append((i, j))
    texts = [" ".join(r["text"] for r in rows[i:j]) for i, j in pairs]
    matrix = encoder.encode(texts)
    with (folder / "index.tmp").open("wb") as out:
        np.savez(
            out,
            vectors=matrix,
            text=np.array(texts),
            starts=np.array([rows[i]["start"] for i, j in pairs]),
            ends=np.array([rows[j - 1]["end"] for i, j in pairs]),
        )
    (folder / "index.tmp").replace(folder / "index.npz")


def load_index(folder):
    with np.load(folder / "index.npz", allow_pickle=False) as data:
        return {k: data[k] for k in data.files}


def search(indices, encoder, query, limit=10):
    vector = encoder.encode([query])[0]
    words = lex(query)
    hits = []
    for key, index in indices.items():
        scores = index["vectors"] @ vector
        for i, phrase in enumerate(index["text"]):
            match = len(words & lex(phrase)) / max(1, len(words))
            score = (
                float(scores[i])
                + 0.14 * match
                + (0.08 if query.lower() in phrase.lower() else 0.0)
            )
            hits.append(
                dict(
                    id=key,
                    start=float(index["starts"][i]),
                    end=float(index["ends"][i]),
                    text=str(phrase),
                    score=round(score, 5),
                )
            )
    best = []
    for h in sorted(hits, key=lambda e: -e["score"]):
        if any(b["id"] == h["id"] and abs(b["start"] - h["start"]) < 9 for b in best):
            continue
        best.append(h)
        if len(best) >= limit:
            break
    return best
