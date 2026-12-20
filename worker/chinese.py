def recognize(samples, models):
    import sherpa_onnx
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    model = sherpa_onnx.OfflineRecognizer.from_sense_voice(
        model=str(models / "zh/model.int8.onnx"),
        tokens=str(models / "zh/tokens.txt"),
        language="zh",
        use_itn=True,
        num_threads=3,
    )
    spans = get_speech_timestamps(
        samples,
        VadOptions(
            min_silence_duration_ms=480,
            min_speech_duration_ms=160,
            max_speech_duration_s=13.0,
            speech_pad_ms=200,
        ),
    )
    rows = []
    for span in spans:
        start, end = span["start"], span["end"]
        stream = model.create_stream()
        stream.accept_waveform(16000, samples[start:end])
        model.decode_stream(stream)
        text = stream.result.text.strip()
        if text:
            rows.append(
                dict(
                    start=round(start / 16000, 2), end=round(end / 16000, 2), text=text
                )
            )
        print("ASR", int(100 * end / max(1, len(samples))), flush=True)
    return dict(duration=round(len(samples) / 16000, 2), language="zh", segments=rows)
