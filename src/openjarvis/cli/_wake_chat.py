"""Hands-free chat: "Hey Jarvis" activation, end-of-speech capture, barge-in.

Builds on the push-to-talk voice helpers in :mod:`openjarvis.cli._voice_chat`.
The chat loop calls :meth:`WakeSession.listen` instead of reading input and
:meth:`WakeSession.speak` instead of :func:`speak`.
"""

from __future__ import annotations

import logging
import threading
from pathlib import Path
from typing import Any, Optional

from openjarvis.cli._voice_chat import (
    VOICE_EXIT,
    VoiceSession,
    _terminal_safe_text,
    speak,
)

logger = logging.getLogger(__name__)

# The assistant's own voice reaches the microphone while it speaks, so barge-in
# needs a more confident detection than idle listening does.
_BARGE_IN_MIN_THRESHOLD = 0.8


class WakeSession:
    """Own the microphone, wake-word detector and listener for a chat session."""

    def __init__(
        self,
        voice: VoiceSession,
        *,
        threshold: float = 0.5,
        model_path: Optional[str] = None,
        phrase: Optional[str] = None,
        listener: Any = None,
    ) -> None:
        from openjarvis.speech.wake_word import DEFAULT_WAKE_PHRASE

        self.voice = voice
        self.threshold = threshold
        self.barge_in_threshold = max(threshold, _BARGE_IN_MIN_THRESHOLD)
        self._model_path = model_path
        self.phrase = phrase or DEFAULT_WAKE_PHRASE
        self.listener = listener
        self._mic: Any = None
        # Set after barge-in: the wake word was already heard, so the next
        # turn goes straight to recording the request.
        self._pending_wake = False

    @property
    def _name(self) -> str:
        return self.phrase.split()[-1].capitalize()

    def start(self, console: Any) -> bool:
        """Load the model and open the microphone; print why on failure."""
        if self.listener is not None:
            return True
        from openjarvis.speech.wake_word import (
            MicStream,
            WakeListener,
            WakeWordDetector,
            WakeWordUnavailable,
            default_wake_model_path,
            ensure_wake_model,
        )

        try:
            if self._model_path:
                model = Path(self._model_path).expanduser()
                if not model.is_file():
                    raise WakeWordUnavailable(f"Wake-word model not found: {model}")
            else:
                if not default_wake_model_path().is_file():
                    console.print("[dim]Downloading the wake-word model (7 MB)…[/dim]")
                model = ensure_wake_model()
            detector = WakeWordDetector(model)
            self._mic = MicStream()
            self._mic.start()
        except Exception as exc:
            console.print(
                f"[red]Hands-free mode unavailable: {_terminal_safe_text(exc)}[/red]"
            )
            self.stop()
            return False
        self.listener = WakeListener(self._mic, detector, threshold=self.threshold)
        return True

    def stop(self) -> None:
        if self._mic is not None:
            try:
                self._mic.stop()
            except Exception:
                logger.debug("Closing the microphone failed", exc_info=True)
            self._mic = None

    def listen(self, console: Any) -> Optional[str] | object:
        """Wait for the wake word and return the spoken request.

        Returns the request text, None when the turn should be skipped (false
        trigger or nothing said), or ``VOICE_EXIT`` on Ctrl-C.
        """
        from openjarvis.speech.voice_io import play_chime
        from openjarvis.speech.wake_word import frames_to_wav, strip_wake_phrase

        try:
            if not self._pending_wake:
                console.print(
                    f"[dim cyan]Waiting for “{self.phrase.title()}”…[/dim cyan]"
                )
                self.listener.wait_for_wake()
            self._pending_wake = False
            play_chime()
            console.print("[dim cyan]Listening… (stops when you finish)[/dim cyan]")
            frames, _heard = self.listener.capture_request()
        except KeyboardInterrupt:
            return VOICE_EXIT
        except Exception as exc:
            console.print(f"[red]Mic error: {_terminal_safe_text(exc)}[/red]")
            return VOICE_EXIT

        backend = self.voice.get_stt_backend()
        if backend is None:
            console.print(
                "[red]No speech-to-text backend available. "
                "Install it with: uv sync --extra speech[/red]"
            )
            return VOICE_EXIT

        console.print("[dim]Transcribing…[/dim]")
        kwargs: dict[str, Any] = {
            "format": "wav",
            "language": self.voice.get_stt_language(),
        }
        if getattr(backend, "supports_hotwords", False):
            kwargs["hotwords"] = self._name
        try:
            text = backend.transcribe(frames_to_wav(frames), **kwargs).text.strip()
        except Exception as exc:
            console.print(f"[red]Transcription error: {_terminal_safe_text(exc)}[/red]")
            return None

        request = strip_wake_phrase(text, self.phrase)
        if request is None:
            # The acoustic model fired on something that only sounded like the
            # wake phrase ("Hey Travis"); the transcript is the second opinion.
            console.print(
                f"[dim]Ignored — didn't hear “{self.phrase.title()}” "
                f"(heard: {_terminal_safe_text(text) or 'nothing'}).[/dim]"
            )
            return None
        if not request:
            console.print("[dim]Nothing heard after the wake word.[/dim]")
            return None
        console.print(f"[bold]You (voice):[/bold] {_terminal_safe_text(request)}")
        return request

    def speak(self, text: str, console: Any) -> None:
        """Speak a reply while listening for the wake word to interrupt it."""
        interrupt = threading.Event()
        done = threading.Event()
        # Audio captured while the model was generating is stale.
        self.listener.reset()

        def watch() -> None:
            try:
                if self.listener.wait_for_wake(done, threshold=self.barge_in_threshold):
                    interrupt.set()
            except Exception:
                logger.debug("Barge-in listener failed", exc_info=True)

        watcher = threading.Thread(target=watch, name="wake-barge-in", daemon=True)
        watcher.start()
        try:
            speak(text, console, self.voice, interrupt=interrupt)
        finally:
            done.set()
            watcher.join(timeout=1.0)

        if interrupt.is_set():
            console.print("[dim]Interrupted.[/dim]")
            self._pending_wake = True
        else:
            # Drop the echo of the reply so it cannot trigger the next turn.
            self.listener.reset()


__all__ = ["WakeSession"]
