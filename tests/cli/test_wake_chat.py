"""Hands-free chat: wake verification, barge-in and CLI wiring."""

from __future__ import annotations

import threading
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from click.testing import CliRunner

from openjarvis.cli._voice_chat import VOICE_EXIT, speak
from openjarvis.cli._wake_chat import WakeSession
from openjarvis.speech.tts import TTSResult


class _Console:
    def __init__(self) -> None:
        self.messages: list[str] = []

    def print(self, message="", *args, **kwargs) -> None:
        self.messages.append(str(message))

    @property
    def text(self) -> str:
        return "\n".join(self.messages)


class _Listener:
    """Scripted stand-in for WakeListener."""

    def __init__(self, *, barge_in: bool = False) -> None:
        self.waits: list[float | None] = []
        self.captures = 0
        self.resets = 0
        self.barge_in = barge_in

    def wait_for_wake(self, stop=None, *, threshold=None) -> bool:
        self.waits.append(threshold)
        if stop is None:
            return True
        # Barge-in watcher: either "hear" the wake word or wait for the reply
        # to finish.
        if self.barge_in:
            return True
        stop.wait(2.0)
        return False

    def capture_request(self):
        self.captures += 1
        return [b"\x00\x00" * 1280], True

    def reset(self) -> None:
        self.resets += 1


class _STT:
    supports_hotwords = True

    def __init__(self, text: str) -> None:
        self.text = text
        self.calls: list[dict] = []

    def transcribe(self, audio, **kwargs):
        self.calls.append(kwargs)
        return SimpleNamespace(text=self.text)


def _voice(stt) -> MagicMock:
    voice = MagicMock()
    voice.get_stt_backend.return_value = stt
    voice.get_stt_language.return_value = None
    return voice


@pytest.fixture(autouse=True)
def _no_audio(monkeypatch):
    monkeypatch.setattr("openjarvis.speech.voice_io.play_chime", lambda **kw: None)
    monkeypatch.setattr(
        "openjarvis.speech.wake_word.frames_to_wav", lambda frames, **kw: b"wav"
    )


def test_listen_returns_the_request_after_the_wake_phrase():
    stt = _STT("Hey Jarvis, what's the weather?")
    session = WakeSession(_voice(stt), listener=_Listener())

    assert session.listen(_Console()) == "what's the weather?"
    assert stt.calls[0]["hotwords"] == "Jarvis"


def test_listen_ignores_a_false_trigger():
    console = _Console()
    session = WakeSession(
        _voice(_STT("Hey Travis, how are you?")), listener=_Listener()
    )

    assert session.listen(console) is None
    assert "Ignored" in console.text


def test_listen_skips_hotwords_for_backends_without_support():
    stt = _STT("Hey Jarvis, hi")
    stt.supports_hotwords = False
    session = WakeSession(_voice(stt), listener=_Listener())

    session.listen(_Console())

    assert "hotwords" not in stt.calls[0]


def test_listen_with_only_the_wake_phrase_asks_again():
    console = _Console()
    session = WakeSession(_voice(_STT("Hey Jarvis.")), listener=_Listener())

    assert session.listen(console) is None
    assert "Nothing heard" in console.text


def test_listen_exits_on_ctrl_c():
    listener = _Listener()
    listener.wait_for_wake = MagicMock(side_effect=KeyboardInterrupt)
    session = WakeSession(_voice(_STT("")), listener=listener)

    assert session.listen(_Console()) is VOICE_EXIT


def test_listen_without_stt_backend_exits():
    session = WakeSession(_voice(None), listener=_Listener())

    assert session.listen(_Console()) is VOICE_EXIT


def test_barge_in_interrupts_and_records_the_next_request(monkeypatch):
    spoken: list[threading.Event | None] = []

    def fake_speak(text, console, session, *, interrupt=None):
        # Playback runs until the barge-in watcher sets the event.
        assert interrupt is not None
        interrupt.wait(2.0)
        spoken.append(interrupt)

    monkeypatch.setattr("openjarvis.cli._wake_chat.speak", fake_speak)
    listener = _Listener(barge_in=True)
    session = WakeSession(_voice(_STT("Hey Jarvis, stop")), listener=listener)
    console = _Console()

    session.speak("A long reply.", console)

    assert spoken and spoken[0].is_set()
    assert "Interrupted" in console.text
    # Barge-in demands more confidence than idle listening (echo).
    assert listener.waits == [session.barge_in_threshold]
    assert session.barge_in_threshold >= 0.8

    # The wake word was already heard, so the next turn records immediately.
    assert session.listen(console) == "stop"
    assert listener.waits == [session.barge_in_threshold]
    assert listener.captures == 1


def test_reply_without_barge_in_discards_the_echo(monkeypatch):
    monkeypatch.setattr("openjarvis.cli._wake_chat.speak", lambda *a, **kw: None)
    listener = _Listener()
    session = WakeSession(_voice(_STT("")), listener=listener)

    session.speak("Short reply.", _Console())

    # Once before speaking (stale audio) and once after (our own echo).
    assert listener.resets == 2
    assert session._pending_wake is False


# ---------------------------------------------------------------------------
# speak(interrupt=...)
# ---------------------------------------------------------------------------


class _Backend:
    backend_id = "kokoro"

    def __init__(self) -> None:
        self.spoken: list[str] = []

    def synthesize(self, text, **kwargs):
        self.spoken.append(text)
        return TTSResult(audio=text.encode(), sample_rate=24000, format="wav")


def test_speak_stops_after_the_current_sentence_when_interrupted(monkeypatch):
    from openjarvis.cli._voice_chat import VoiceSession

    backend = _Backend()
    session = VoiceSession(
        config=SimpleNamespace(
            speech=SimpleNamespace(
                tts_backend="kokoro", voice_id="bm_george", voice_speed=1.0
            )
        )
    )
    monkeypatch.setattr(session, "get_tts_backend", lambda: backend)
    interrupt = threading.Event()
    played: list[tuple[bytes, object]] = []

    def play(audio, sample_rate=24000, *, interrupt=None):
        played.append((audio, interrupt))
        interrupt.set()  # the user said "Hey Jarvis" during this sentence

    monkeypatch.setattr("openjarvis.speech.voice_io.play_wav", play)

    speak(
        "First sentence is here. Second sentence follows. Third one too.",
        _Console(),
        session,
        interrupt=interrupt,
    )

    assert [audio for audio, _ in played] == [b"First sentence is here."]
    assert played[0][1] is interrupt


def test_speak_without_interrupt_keeps_the_old_playback_call(monkeypatch):
    from openjarvis.cli._voice_chat import VoiceSession

    backend = _Backend()
    session = VoiceSession(
        config=SimpleNamespace(
            speech=SimpleNamespace(
                tts_backend="kokoro", voice_id="bm_george", voice_speed=1.0
            )
        )
    )
    monkeypatch.setattr(session, "get_tts_backend", lambda: backend)
    calls: list[dict] = []
    monkeypatch.setattr(
        "openjarvis.speech.voice_io.play_wav",
        lambda audio, **kwargs: calls.append(kwargs),
    )

    speak("Just one sentence here.", _Console(), session)

    assert calls == [{"sample_rate": 24000}]


# ---------------------------------------------------------------------------
# CLI wiring
# ---------------------------------------------------------------------------


def test_listen_command_runs_chat_in_wake_mode():
    from openjarvis.cli.listen_cmd import listen

    with patch("openjarvis.cli.chat_cmd.chat") as chat:
        result = CliRunner().invoke(listen, ["-m", "qwen3.5:9b", "--threshold", "0.7"])

    assert result.exit_code == 0, result.output
    kwargs = chat.call_args.kwargs
    assert kwargs["wake_mode"] is True
    assert kwargs["voice_mode"] is True
    assert kwargs["wake_threshold"] == 0.7
    assert kwargs["model_name"] == "qwen3.5:9b"
    assert kwargs["skip_runtime_panel"] is True


def test_listen_is_registered_on_the_cli():
    from openjarvis.cli import cli

    result = CliRunner().invoke(cli, ["listen", "--help"])

    assert result.exit_code == 0
    assert "Hey Jarvis" in result.output


def test_chat_wake_exits_when_hands_free_mode_cannot_start():
    from openjarvis.cli.chat_cmd import chat
    from openjarvis.core.config import JarvisConfig

    engine = MagicMock()
    engine.engine_id = "mock"
    config = JarvisConfig()
    config.intelligence.default_model = "test-model"

    with (
        patch("openjarvis.cli.chat_cmd.load_config", return_value=config),
        patch("openjarvis.engine.get_engine", return_value=("mock", engine)),
        patch("openjarvis.intelligence.register_builtin_models"),
        patch("openjarvis.cli._wake_chat.WakeSession.start", return_value=False),
    ):
        result = CliRunner().invoke(chat, ["--wake", "--model", "test-model"])

    assert result.exit_code == 1


def test_chat_wake_answers_a_spoken_request():
    from openjarvis.cli.chat_cmd import chat
    from openjarvis.core.config import JarvisConfig

    engine = MagicMock()
    engine.engine_id = "mock"
    engine.generate.return_value = {"content": "It is sunny."}
    config = JarvisConfig()
    config.intelligence.default_model = "test-model"
    config.agent.default_agent = "none"
    config.agent.context_from_memory = False
    spoken: list[str] = []

    with (
        patch("openjarvis.cli.chat_cmd.load_config", return_value=config),
        patch("openjarvis.engine.get_engine", return_value=("mock", engine)),
        patch("openjarvis.intelligence.register_builtin_models"),
        patch("openjarvis.memory.build_memory_service", return_value=None),
        patch("openjarvis.cli._wake_chat.WakeSession.start", return_value=True),
        patch(
            "openjarvis.cli._wake_chat.WakeSession.listen",
            side_effect=["what's the weather?", VOICE_EXIT],
        ),
        patch(
            "openjarvis.cli._wake_chat.WakeSession.speak",
            side_effect=lambda text, console: spoken.append(text),
        ),
    ):
        result = CliRunner().invoke(chat, ["--wake", "--model", "test-model"])

    assert result.exit_code == 0, result.output
    assert spoken == ["It is sunny."]
    user_turn = engine.generate.call_args.args[0][-1]
    assert user_turn.content == "what's the weather?"
