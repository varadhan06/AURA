"""``jarvis listen`` -- hands-free voice assistant ("Hey Jarvis")."""

from __future__ import annotations

import click


@click.command()
@click.option("-e", "--engine", "engine_key", default=None, help="Engine backend.")
@click.option("-m", "--model", "model_name", default=None, help="Model id.")
@click.option("-a", "--agent", "agent_name", default=None, help="Agent type.")
@click.option(
    "--threshold",
    type=click.FloatRange(0.0, 1.0),
    default=0.5,
    show_default=True,
    help="Wake-word confidence needed to activate. Raise it if it triggers too often.",
)
@click.option(
    "--wake-model",
    type=click.Path(dir_okay=False),
    default=None,
    help="Custom LiveKit WakeWord .onnx model (default: the bundled 'Hey Jarvis').",
)
@click.pass_context
def listen(
    ctx: click.Context,
    engine_key: str | None,
    model_name: str | None,
    agent_name: str | None,
    threshold: float,
    wake_model: str | None,
) -> None:
    """Hands-free voice assistant: say "Hey Jarvis", then your question.

    Recording stops when you finish talking and the reply is spoken aloud.
    Say "Hey Jarvis" during a reply to interrupt it. Same as
    ``jarvis chat --wake``.

    Requires the speech, voice and wake extras:
    ``uv sync --extra speech --extra voice --extra wake``.
    """
    from openjarvis.cli.chat_cmd import chat

    ctx.invoke(
        chat,
        engine_key=engine_key,
        model_name=model_name,
        agent_name=agent_name,
        voice_mode=True,
        wake_mode=True,
        wake_threshold=threshold,
        wake_model=wake_model,
        # Hands-free sessions should not stop at an interactive panel.
        skip_runtime_panel=True,
    )


__all__ = ["listen"]
