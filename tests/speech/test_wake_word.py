"""Wake-word activation: phrase verification, model integrity, end-of-speech."""

from __future__ import annotations

import hashlib
import sys
import threading
import types
from pathlib import Path

import numpy as np
import pytest

from openjarvis.speech import wake_word
from openjarvis.speech.wake_word import (
    FRAME_SAMPLES,
    SpeechEndpointer,
    WakeListener,
    WakeWordUnavailable,
    ensure_wake_model,
    frames_to_wav,
    strip_wake_phrase,
)

# ---------------------------------------------------------------------------
# strip_wake_phrase
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("transcript", "expected"),
    [
        ("Hey Jarvis, what's the weather today?", "what's the weather today?"),
        ("hey jarvis what time is it", "what time is it"),
        ("Hey, Jarvis! Turn on the lights.", "Turn on the lights."),
        ("Jarvis, set a timer for five minutes.", "set a timer for five minutes."),
        # Pre-roll can carry the end of earlier speech before the phrase.
        ("so anyway. Hey Jarvis, call mom", "call mom"),
        ("Hey Jarvis.", ""),
    ],
)
def test_strip_wake_phrase_returns_the_request(transcript, expected):
    assert strip_wake_phrase(transcript) == expected


@pytest.mark.parametrize(
    "transcript",
    [
        # The near miss the acoustic model scored 0.908 in testing.
        "Hey Travis, how are you?",
        # The name mid-sentence is a mention, not an address.
        "I was reading about Jarvis Cocker yesterday.",
        "Harvest season starts soon.",
        "",
    ],
)
def test_strip_wake_phrase_rejects_near_misses(transcript):
    assert strip_wake_phrase(transcript) is None


def test_strip_wake_phrase_supports_custom_phrases():
    assert strip_wake_phrase("OK computer, play music", "ok computer") == "play music"
    assert strip_wake_phrase("Computer, lights", "ok computer") == "lights"
    assert strip_wake_phrase("Hey Jarvis, lights", "ok computer") is None


def test_strip_wake_phrase_rejects_an_empty_phrase():
    with pytest.raises(ValueError):
        strip_wake_phrase("hello", "  ")


# ---------------------------------------------------------------------------
# ensure_wake_model
# ---------------------------------------------------------------------------

_MODEL = b"fake onnx weights"
_MODEL_SHA = hashlib.sha256(_MODEL).hexdigest()


def _downloader(payload: bytes, calls: list[str]):
    def download(url: str, dest: Path) -> None:
        calls.append(url)
        dest.write_bytes(payload)

    return download


def test_ensure_wake_model_downloads_and_verifies(tmp_path):
    calls: list[str] = []
    target = tmp_path / "wake" / "hey_jarvis.onnx"

    path = ensure_wake_model(
        target,
        url="https://example/m.onnx",
        sha256=_MODEL_SHA,
        download=_downloader(_MODEL, calls),
    )

    assert path == target
    assert target.read_bytes() == _MODEL
    assert calls == ["https://example/m.onnx"]
    assert list(target.parent.iterdir()) == [target]  # no temp file left


def test_ensure_wake_model_rejects_a_tampered_download(tmp_path):
    target = tmp_path / "hey_jarvis.onnx"

    with pytest.raises(WakeWordUnavailable, match="integrity check"):
        ensure_wake_model(target, sha256=_MODEL_SHA, download=_downloader(b"evil", []))

    assert not target.exists()
    assert list(tmp_path.iterdir()) == []


def test_ensure_wake_model_reuses_a_verified_copy(tmp_path):
    target = tmp_path / "hey_jarvis.onnx"
    target.write_bytes(_MODEL)
    calls: list[str] = []

    ensure_wake_model(target, sha256=_MODEL_SHA, download=_downloader(_MODEL, calls))

    assert calls == []


def test_ensure_wake_model_replaces_a_corrupt_copy(tmp_path):
    target = tmp_path / "hey_jarvis.onnx"
    target.write_bytes(b"truncated")
    calls: list[str] = []

    ensure_wake_model(target, sha256=_MODEL_SHA, download=_downloader(_MODEL, calls))

    assert len(calls) == 1
    assert target.read_bytes() == _MODEL


def test_ensure_wake_model_wraps_network_errors(tmp_path):
    def failing(url: str, dest: Path) -> None:
        raise OSError("offline")

    with pytest.raises(WakeWordUnavailable, match="offline"):
        ensure_wake_model(tmp_path / "m.onnx", sha256=_MODEL_SHA, download=failing)
    assert list(tmp_path.iterdir()) == []


def test_pinned_model_matches_the_release_asset():
    assert wake_word.WAKE_MODEL_URL.endswith(
        f"/{wake_word.WAKE_MODEL_VERSION}/hey_jarvis.onnx"
    )
    assert len(wake_word.WAKE_MODEL_SHA256) == 64


# ---------------------------------------------------------------------------
# SpeechEndpointer
# ---------------------------------------------------------------------------


class _ScriptedVAD:
    """Return one speech probability per frame from a script."""

    def __init__(self, probs: list[float]) -> None:
        self._probs = iter(probs)

    def reset(self) -> None:
        pass

    def probabilities(self, frame):
        return [next(self._probs, 0.0)]


_FRAME = np.zeros(FRAME_SAMPLES, dtype=np.int16)
_FRAME_SECONDS = FRAME_SAMPLES / 16000


def _frames_until_done(endpointer: SpeechEndpointer, limit: int = 1000) -> int:
    for n in range(1, limit + 1):
        if endpointer.feed(_FRAME):
            return n
    raise AssertionError("endpointer never finished")


def test_endpointer_stops_after_trailing_silence():
    speech = [0.9] * 10
    ep = SpeechEndpointer(_ScriptedVAD(speech), end_silence=0.8)

    n = _frames_until_done(ep)

    assert ep.heard_speech
    assert n == len(speech) + round(0.8 / _FRAME_SECONDS)


def test_endpointer_pauses_shorter_than_end_silence_do_not_stop():
    probs = [0.9] * 5 + [0.0] * 5 + [0.9] * 5  # 0.4 s pause mid-sentence
    ep = SpeechEndpointer(_ScriptedVAD(probs), end_silence=0.8)

    n = _frames_until_done(ep)

    assert n > len(probs)


def test_endpointer_gives_up_when_nobody_speaks():
    ep = SpeechEndpointer(_ScriptedVAD([]), start_timeout=1.6)

    n = _frames_until_done(ep)

    assert not ep.heard_speech
    assert n == round(1.6 / _FRAME_SECONDS)


def test_endpointer_enforces_the_maximum_length():
    ep = SpeechEndpointer(_ScriptedVAD([0.9] * 1000), max_seconds=2.0)

    n = _frames_until_done(ep)

    assert n == round(2.0 / _FRAME_SECONDS)


def test_energy_vad_flags_loud_frames():
    vad = wake_word.EnergyVAD(threshold=500)
    assert vad.probabilities(np.full(FRAME_SAMPLES, 2000, dtype=np.int16)) == [1.0]
    assert vad.probabilities(np.zeros(FRAME_SAMPLES, dtype=np.int16)) == [0.0]


# ---------------------------------------------------------------------------
# WakeListener
# ---------------------------------------------------------------------------


class _FakeMic:
    def __init__(self, frames: list) -> None:
        self.frames = list(frames)
        self.drained = 0

    def read(self, timeout: float = 0.5):
        return self.frames.pop(0) if self.frames else None

    def drain(self) -> None:
        self.drained += 1
        self.frames.clear()


class _FakeDetector:
    def __init__(self, scores: list[float]) -> None:
        self.scores = list(scores)
        self.resets = 0

    def score(self, frame) -> float:
        return self.scores.pop(0) if self.scores else 0.0

    def reset(self) -> None:
        self.resets += 1


def _frame(value: int) -> np.ndarray:
    return np.full(FRAME_SAMPLES, value, dtype=np.int16)


def test_listener_captures_the_wake_phrase_and_the_request():
    # Frames 0-2 precede the detection on frame 2; 3-5 are the request.
    mic = _FakeMic([_frame(i) for i in range(6)])
    detector = _FakeDetector([0.1, 0.2, 0.95])
    listener = WakeListener(
        mic,
        detector,
        vad_factory=lambda: _ScriptedVAD([0.9, 0.0, 0.0]),
        endpointer_kwargs={"end_silence": 2 * _FRAME_SECONDS},
    )

    assert listener.wait_for_wake() is True
    frames, heard = listener.capture_request()

    assert [int(f[0]) for f in frames] == [0, 1, 2, 3, 4, 5]
    assert heard
    assert detector.resets == 1
    assert listener.last_score == pytest.approx(0.95)


def test_listener_wait_returns_false_when_stopped():
    stop = threading.Event()
    stop.set()
    listener = WakeListener(_FakeMic([]), _FakeDetector([]))

    assert listener.wait_for_wake(stop) is False


def test_listener_honours_a_per_call_threshold():
    stop = threading.Event()
    detector = _FakeDetector([0.7])
    mic = _FakeMic([_frame(0)])

    def read(timeout: float = 0.5):
        if not mic.frames:
            stop.set()
            return None
        return mic.frames.pop(0)

    mic.read = read  # type: ignore[method-assign]
    listener = WakeListener(mic, detector, threshold=0.5)

    # 0.7 would wake an idle listener but not one guarding against echo.
    assert listener.wait_for_wake(stop, threshold=0.8) is False


def test_listener_reset_drops_stale_audio():
    mic = _FakeMic([_frame(1)])
    detector = _FakeDetector([])
    listener = WakeListener(mic, detector)

    listener.reset()

    assert mic.drained == 1
    assert mic.frames == []
    assert detector.resets == 1


def test_frames_to_wav_encodes_mono_16k():
    import io
    import wave

    wav = frames_to_wav([_frame(1), _frame(2)])

    with wave.open(io.BytesIO(wav)) as w:
        assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (1, 16000, 2)
        assert w.getnframes() == 2 * FRAME_SAMPLES


# ---------------------------------------------------------------------------
# Interruptible playback
# ---------------------------------------------------------------------------


class _FakeStream:
    active = True


def _fake_sounddevice(monkeypatch):
    sd = types.SimpleNamespace(played=[], stopped=0, waited=0, stream=_FakeStream())
    sd.play = lambda data, sr: sd.played.append((len(data), sr))

    def stop():
        sd.stopped += 1
        sd.stream.active = False

    def wait():
        sd.waited += 1

    sd.stop = stop
    sd.wait = wait
    sd.get_stream = lambda: sd.stream
    monkeypatch.setitem(sys.modules, "sounddevice", sd)
    # soundfile is an optional extra; decode the test WAV with the stdlib.
    monkeypatch.setitem(sys.modules, "soundfile", types.SimpleNamespace(read=_read_wav))
    return sd


def _read_wav(buf, dtype="float32"):
    import wave

    with wave.open(buf) as w:
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
        return pcm.astype(np.float32) / 32768.0, w.getframerate()


def _wav(seconds: float = 5.0) -> bytes:
    return frames_to_wav([np.zeros(int(16000 * seconds), dtype=np.int16)])


def test_play_wav_stops_when_interrupted(monkeypatch):
    from openjarvis.speech.voice_io import play_wav

    sd = _fake_sounddevice(monkeypatch)
    interrupt = threading.Event()
    threading.Timer(0.05, interrupt.set).start()

    play_wav(_wav(), interrupt=interrupt)

    assert sd.stopped == 1
    assert sd.waited == 0


def test_play_wav_without_interrupt_blocks_until_done(monkeypatch):
    from openjarvis.speech.voice_io import play_wav

    sd = _fake_sounddevice(monkeypatch)

    play_wav(_wav(0.1))

    assert sd.waited == 1
    assert sd.stopped == 0
