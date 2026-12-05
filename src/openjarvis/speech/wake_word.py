"""Hands-free voice activation: wake-word detection and end-of-speech capture.

The pipeline shares one microphone stream between three consumers so no audio
falls between them:

1. :class:`WakeWordDetector` scores every 80 ms frame with LiveKit WakeWord's
   ``hey_jarvis`` model (Apache-2.0 code and weights).
2. After a detection, :class:`SpeechEndpointer` keeps recording until the
   speaker stops, using the Silero VAD model bundled with faster-whisper (an
   energy threshold is the fallback when faster-whisper is not installed).
3. :func:`strip_wake_phrase` checks the transcript of the captured audio -- the
   pre-roll includes the wake phrase itself -- and rejects near misses such as
   "Hey Travis" that the acoustic model alone can confuse.

Heavy imports (numpy, sounddevice, onnxruntime) stay inside functions so that
importing this module from the CLI does not load them.
"""

from __future__ import annotations

import collections
import hashlib
import logging
import os
import queue
import re
import tempfile
import threading
from pathlib import Path
from typing import Any, Callable, Deque, Optional

logger = logging.getLogger(__name__)

SAMPLE_RATE = 16000
# One LiveKit WakeWord model step. Frames of this size keep detection, VAD and
# the pre-roll buffer aligned on the same unit.
FRAME_SAMPLES = 1280  # 80 ms

DEFAULT_WAKE_PHRASE = "hey jarvis"
DEFAULT_THRESHOLD = 0.5

# Pinned release asset. The digest matches the one GitHub publishes for the
# asset, so a tampered or truncated download is rejected before it is loaded.
WAKE_MODEL_VERSION = "v2.1.4"
WAKE_MODEL_URL = (
    "https://github.com/livekit/livekit-wakeword/releases/download/"
    f"{WAKE_MODEL_VERSION}/hey_jarvis.onnx"
)
WAKE_MODEL_SHA256 = "8b554c50809888ac14f67fa21acc3bd85e58f5678ee4f2be5d0041f9a2e62843"

_INSTALL_HINT = "Install the wake-word extra: uv sync --extra speech --extra wake"


class WakeWordUnavailable(RuntimeError):
    """Raised when a wake-word dependency or model cannot be loaded."""


# ---------------------------------------------------------------------------
# Model download
# ---------------------------------------------------------------------------


def default_wake_model_path() -> Path:
    """Location of the bundled ``hey_jarvis`` model under the config dir."""
    from openjarvis.core.config import get_config_dir

    return get_config_dir() / "models" / "wakeword" / "hey_jarvis.onnx"


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _download(url: str, dest: Path) -> None:
    import httpx

    with httpx.stream("GET", url, follow_redirects=True, timeout=60.0) as resp:
        resp.raise_for_status()
        with open(dest, "wb") as fh:
            for chunk in resp.iter_bytes():
                fh.write(chunk)


def ensure_wake_model(
    path: Optional[Path] = None,
    *,
    url: str = WAKE_MODEL_URL,
    sha256: str = WAKE_MODEL_SHA256,
    download: Callable[[str, Path], None] = _download,
) -> Path:
    """Return a verified copy of the wake-word model, downloading it once.

    The file is written to a temporary name next to its destination and only
    moved into place after its SHA-256 matches, so an interrupted or tampered
    download never becomes the model that later runs.
    """
    target = path or default_wake_model_path()
    if target.is_file():
        if _sha256(target) == sha256:
            return target
        logger.warning(
            "Wake-word model at %s failed verification; re-downloading", target
        )

    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        prefix=".hey_jarvis-", suffix=".part", dir=target.parent
    )
    os.close(fd)
    tmp = Path(tmp_name)
    try:
        try:
            download(url, tmp)
        except Exception as exc:
            raise WakeWordUnavailable(
                f"Could not download the wake-word model: {exc}"
            ) from exc
        actual = _sha256(tmp)
        if actual != sha256:
            raise WakeWordUnavailable(
                "Downloaded wake-word model failed its integrity check "
                f"(expected sha256 {sha256}, got {actual})."
            )
        os.replace(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)
    return target


# ---------------------------------------------------------------------------
# Wake phrase verification
# ---------------------------------------------------------------------------


def _phrase_words(phrase: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", phrase.lower())


def strip_wake_phrase(
    transcript: str, phrase: str = DEFAULT_WAKE_PHRASE
) -> Optional[str]:
    """Return the request that follows the wake phrase, or None if it is absent.

    The full phrase ("hey jarvis") may appear anywhere, because the pre-roll can
    carry the tail of earlier speech. The name alone ("Jarvis, ...") counts only
    at the very start, so an incidental mention ("I read about Jarvis Cocker")
    is still rejected. An empty string means the phrase was said with nothing
    after it.
    """
    words = _phrase_words(phrase)
    if not words:
        raise ValueError("Wake phrase must contain at least one word")
    text = transcript.strip()
    sep = r"[\W_]+"
    full = re.compile(r"\b" + sep.join(map(re.escape, words)) + r"\b", re.IGNORECASE)
    match = full.search(text)
    if match is None and len(words) > 1:
        match = re.match(r"[\W_]*" + re.escape(words[-1]) + r"\b", text, re.IGNORECASE)
    if match is None:
        return None
    return text[match.end() :].lstrip(" \t\n,.!?:;-").strip()


# ---------------------------------------------------------------------------
# Voice activity detection
# ---------------------------------------------------------------------------


class SileroVAD:
    """Streaming wrapper around the Silero VAD model shipped with faster-whisper.

    faster-whisper only exposes whole-buffer inference, so this runs the same
    ONNX session one 512-sample chunk at a time and carries the recurrent state
    and 64-sample context between calls.
    """

    CHUNK = 512
    _CONTEXT = 64

    def __init__(self) -> None:
        import numpy as np
        from faster_whisper.vad import get_vad_model

        self._np = np
        self._session = get_vad_model().session
        self.reset()

    def reset(self) -> None:
        np = self._np
        self._h = np.zeros((1, 1, 128), dtype=np.float32)
        self._c = np.zeros((1, 1, 128), dtype=np.float32)
        self._context = np.zeros((1, self._CONTEXT), dtype=np.float32)
        self._pending = np.zeros(0, dtype=np.float32)

    def probabilities(self, frame: Any) -> list[float]:
        """Speech probability for each complete 512-sample chunk in ``frame``."""
        np = self._np
        raw = np.asarray(frame)
        if raw.dtype.kind in "iu":
            audio = raw.astype(np.float32) / 32768.0
        else:
            audio = raw.astype(np.float32)
        self._pending = np.concatenate([self._pending, audio])
        probs: list[float] = []
        while len(self._pending) >= self.CHUNK:
            chunk = self._pending[: self.CHUNK][None, :]
            self._pending = self._pending[self.CHUNK :]
            out, self._h, self._c = self._session.run(
                None,
                {
                    "input": np.concatenate([self._context, chunk], axis=1),
                    "h": self._h,
                    "c": self._c,
                },
            )
            self._context = chunk[:, -self._CONTEXT :]
            probs.append(float(np.ravel(out)[0]))
        return probs


class EnergyVAD:
    """RMS-threshold fallback used when faster-whisper is not installed."""

    def __init__(self, threshold: float = 500.0) -> None:
        self._threshold = threshold

    def reset(self) -> None:
        pass

    def probabilities(self, frame: Any) -> list[float]:
        import numpy as np

        samples = np.asarray(frame, dtype=np.float64)
        rms = float(np.sqrt(np.mean(samples * samples))) if samples.size else 0.0
        return [1.0 if rms > self._threshold else 0.0]


def make_vad() -> Any:
    """Return the Silero streaming VAD, or the energy fallback."""
    try:
        return SileroVAD()
    except Exception:
        logger.debug(
            "Silero VAD unavailable; using the energy threshold", exc_info=True
        )
        return EnergyVAD()


class SpeechEndpointer:
    """Decide when the request after a wake word is finished.

    Recording ends once speech has been followed by ``end_silence`` seconds of
    non-speech, when no speech starts within ``start_timeout`` seconds, or at
    ``max_seconds``. ``heard_speech`` tells the two early exits apart.
    """

    def __init__(
        self,
        vad: Any,
        *,
        start_timeout: float = 4.0,
        end_silence: float = 1.0,
        max_seconds: float = 30.0,
        speech_threshold: float = 0.5,
        silence_threshold: float = 0.35,
        sample_rate: int = SAMPLE_RATE,
    ) -> None:
        self._vad = vad
        self._start_timeout = start_timeout
        self._end_silence = end_silence
        self._max_seconds = max_seconds
        self._speech_threshold = speech_threshold
        self._silence_threshold = silence_threshold
        self._sample_rate = sample_rate
        self._elapsed = 0.0
        self._silence = 0.0
        self.heard_speech = False

    def feed(self, frame: Any) -> bool:
        """Consume one frame of int16 samples; return True when recording ends."""
        probs = self._vad.probabilities(frame)
        step = len(frame) / self._sample_rate
        self._elapsed += step
        if probs:
            per_prob = step / len(probs)
            for prob in probs:
                if prob >= self._speech_threshold:
                    self.heard_speech = True
                    self._silence = 0.0
                elif prob < self._silence_threshold and self.heard_speech:
                    self._silence += per_prob
        # Durations accumulate in float steps (0.08 s ten times is 0.7999...),
        # so compare with a tolerance far below one frame.
        eps = 1e-6
        if self._elapsed >= self._max_seconds - eps:
            return True
        if self.heard_speech:
            return self._silence >= self._end_silence - eps
        return self._elapsed >= self._start_timeout - eps


# ---------------------------------------------------------------------------
# Microphone and detector
# ---------------------------------------------------------------------------


class MicStream:
    """One always-open 16 kHz mono input stream feeding a bounded frame queue.

    When nobody consumes frames (for example while the model is generating),
    the oldest frames are dropped so stale audio never piles up.
    """

    def __init__(self, *, max_seconds: float = 10.0, device: Any = None) -> None:
        self._frames: queue.Queue[Any] = queue.Queue(
            maxsize=max(1, int(max_seconds * SAMPLE_RATE / FRAME_SAMPLES))
        )
        self._device = device
        self._stream: Any = None
        self.overflowed = False

    def _callback(self, indata: Any, _frames: int, _time: Any, status: Any) -> None:
        if status:
            self.overflowed = True
        frame = indata[:, 0].copy() if indata.ndim > 1 else indata.copy()
        try:
            self._frames.put_nowait(frame)
        except queue.Full:
            try:
                self._frames.get_nowait()
            except queue.Empty:
                pass
            self._frames.put_nowait(frame)

    def start(self) -> None:
        try:
            import sounddevice as sd
        except ImportError as exc:
            raise WakeWordUnavailable(
                f"sounddevice is required. {_INSTALL_HINT}"
            ) from exc
        self._stream = sd.InputStream(
            samplerate=SAMPLE_RATE,
            channels=1,
            dtype="int16",
            blocksize=FRAME_SAMPLES,
            device=self._device,
            callback=self._callback,
        )
        self._stream.start()

    def stop(self) -> None:
        if self._stream is not None:
            self._stream.stop()
            self._stream.close()
            self._stream = None

    def read(self, timeout: float = 0.5) -> Any:
        """Return the next frame, or None if none arrived within ``timeout``."""
        try:
            return self._frames.get(timeout=timeout)
        except queue.Empty:
            return None

    def drain(self) -> None:
        """Discard frames captured while nobody was listening."""
        while True:
            try:
                self._frames.get_nowait()
            except queue.Empty:
                return

    def __enter__(self) -> "MicStream":
        self.start()
        return self

    def __exit__(self, *exc: object) -> None:
        self.stop()


class WakeWordDetector:
    """Score audio frames with a LiveKit WakeWord ONNX model."""

    def __init__(self, model_path: Path) -> None:
        try:
            from livekit.wakeword import WakeWordModel
        except ImportError as exc:
            raise WakeWordUnavailable(
                f"livekit-wakeword is not installed. {_INSTALL_HINT}"
            ) from exc
        self._name = Path(model_path).stem
        self._model = WakeWordModel(models=[str(model_path)], sample_rate=SAMPLE_RATE)

    def score(self, frame: Any) -> float:
        scores = self._model.predict(frame)
        if isinstance(scores, dict):
            return float(scores.get(self._name, max(scores.values(), default=0.0)))
        return float(scores)

    def reset(self) -> None:
        self._model.reset()


class WakeListener:
    """Wait for the wake word, then capture the request that follows it.

    ``mic``, ``detector`` and ``vad_factory`` are injectable so the loop can be
    tested without audio hardware or models.
    """

    def __init__(
        self,
        mic: Any,
        detector: Any,
        *,
        threshold: float = DEFAULT_THRESHOLD,
        preroll_seconds: float = 2.0,
        vad_factory: Callable[[], Any] = make_vad,
        endpointer_kwargs: Optional[dict[str, Any]] = None,
    ) -> None:
        self.mic = mic
        self.detector = detector
        self.threshold = threshold
        self._preroll: Deque[Any] = collections.deque(
            maxlen=max(1, int(preroll_seconds * SAMPLE_RATE / FRAME_SAMPLES))
        )
        self._vad_factory = vad_factory
        self._vad: Any = None
        self._endpointer_kwargs = endpointer_kwargs or {}
        self.last_score = 0.0

    def wait_for_wake(
        self,
        stop: Optional[threading.Event] = None,
        *,
        threshold: Optional[float] = None,
    ) -> bool:
        """Block until the wake word is heard (True) or ``stop`` is set (False)."""
        limit = self.threshold if threshold is None else threshold
        while stop is None or not stop.is_set():
            frame = self.mic.read(timeout=0.1)
            if frame is None:
                continue
            self._preroll.append(frame)
            score = self.detector.score(frame)
            if score >= limit:
                self.last_score = score
                self.detector.reset()
                return True
        return False

    def capture_request(self) -> tuple[list[Any], bool]:
        """Record from the pre-roll until the speaker stops.

        Returns the frames (wake phrase included) and whether any speech was
        heard after the detection.
        """
        if self._vad is None:
            self._vad = self._vad_factory()
        self._vad.reset()
        endpointer = SpeechEndpointer(self._vad, **self._endpointer_kwargs)
        frames = list(self._preroll)
        self._preroll.clear()
        while True:
            frame = self.mic.read(timeout=1.0)
            if frame is None:
                # The stream stopped delivering audio; end with what we have.
                break
            frames.append(frame)
            if endpointer.feed(frame):
                break
        return frames, endpointer.heard_speech

    def reset(self) -> None:
        """Forget buffered audio, e.g. after the assistant spoke into the mic."""
        self._preroll.clear()
        self.mic.drain()
        self.detector.reset()


def frames_to_wav(frames: list[Any], sample_rate: int = SAMPLE_RATE) -> bytes:
    """Encode int16 frames as a mono WAV file."""
    import numpy as np

    from openjarvis.speech.voice_io import _frames_to_wav

    pcm = [np.asarray(f, dtype=np.int16).tobytes() for f in frames]
    return _frames_to_wav(pcm, sample_rate)


__all__ = [
    "DEFAULT_THRESHOLD",
    "DEFAULT_WAKE_PHRASE",
    "EnergyVAD",
    "MicStream",
    "SileroVAD",
    "SpeechEndpointer",
    "WakeListener",
    "WakeWordDetector",
    "WakeWordUnavailable",
    "default_wake_model_path",
    "ensure_wake_model",
    "frames_to_wav",
    "strip_wake_phrase",
]
