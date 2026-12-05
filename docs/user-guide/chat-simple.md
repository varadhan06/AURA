# Simple Chat

A lightweight conversational AI with no tools and no agent overhead. This is the simplest possible OpenJarvis setup: just Ollama and a local model. Ideal for general-purpose chat, Q&A, brainstorming, and getting started quickly.

## Quickstart (3 minutes)

### 1. Install Ollama and pull a model

```bash
# Install Ollama: https://ollama.com
ollama pull qwen3.5:4b
```

### 2. Install and initialize OpenJarvis

```bash
git clone https://github.com/open-jarvis/OpenJarvis.git
cd OpenJarvis
uv sync
jarvis init --preset chat-simple --force
```

### 3. Ask a question

```bash
jarvis ask "What is quantum computing?"
```

That's it. No API keys, no tools, no cloud -- just a local model answering your questions.

## CLI Commands

```bash
# Single question
jarvis ask "Explain the difference between TCP and UDP"

# Interactive chat session (multi-turn conversation)
jarvis chat

# Start the API server for the browser or desktop app
jarvis serve

# Override the model for a single query
jarvis ask -m qwen3.5:9b "Explain general relativity"

# Adjust temperature (0.0 = deterministic, 1.0 = creative)
jarvis ask -t 0.2 "List the planets in our solar system"

# Output raw JSON
jarvis ask --json "What is 2+2?"
```

## Configuration Reference

The preset writes this to `~/.openjarvis/config.toml`:

```toml
[engine]
default = "ollama"

[intelligence]
default_model = "qwen3.5:4b"       # Fast and lightweight
# default_model = "qwen3.5:9b"     # Better quality
# default_model = "llama3.1:8b"    # Alternative model

[agent]
default_agent = "simple"            # Single-turn, no tools

[server]
host = "0.0.0.0"
port = 8000
```

### Model options

| Model | Parameters | Speed | Quality | Best for |
|-------|-----------|-------|---------|----------|
| `qwen3.5:4b` | 4B | Fast | Good | Quick answers, lightweight hardware |
| `qwen3.5:9b` | 9B | Balanced | Better | General-purpose chat, explanations |
| `qwen3.5:35b` | 35B | Slower | Best | Complex reasoning, detailed analysis |
| `llama3.1:8b` | 8B | Balanced | Good | Alternative if you prefer Meta models |

To switch models, either edit `~/.openjarvis/config.toml` or override per-query:

```bash
jarvis ask -m qwen3.5:35b "Write a detailed comparison of REST and GraphQL"
```

To pull a new model:

```bash
ollama pull qwen3.5:35b
```

## Using the Browser App

Start the backend server and the React frontend with one command:

```bash
./scripts/quickstart.sh
```

This opens [http://localhost:5173](http://localhost:5173) in your browser with a full chat interface, streaming responses, and an energy monitoring dashboard.

To run just the API server (for use with the desktop app or external clients):

```bash
jarvis serve
```

The server is OpenAI-compatible, so any client that works with the OpenAI API can point to `http://localhost:8000/v1`.

## Using the Desktop App

1. Start the backend: `jarvis serve` (or `./scripts/quickstart.sh`)
2. Download and open the desktop app from the [releases page](https://github.com/open-jarvis/OpenJarvis/releases)
3. The app connects to `http://localhost:8000` automatically

## Switching Models

You can change the default model at any time:

**Edit the config:**

```bash
# Open the config file
${EDITOR:-nano} ~/.openjarvis/config.toml
# Change default_model to your preferred model
```

**Pull and switch in one step:**

```bash
ollama pull deepseek-r1:14b
jarvis ask -m deepseek-r1:14b "Hello"
```

**Use an environment variable:**

```bash
OPENJARVIS_MODEL=qwen3.5:9b jarvis ask "Hello"
```

## Voice mode

Run `jarvis chat --voice` to type a message or press Enter to record speech.
In an interactive terminal, speech models warm up in the background. Only
local TTS backends receive warm-up syntheses.

Replies play sentence by sentence, with at most one additional chunk prefetched.
Ctrl+C interrupts playback and discards queued speech. A backend request already
in progress may finish after the interrupt; the session waits for it before
starting another synthesis request.

## Hands-free mode ("Hey Jarvis")

`jarvis listen` (the same as `jarvis chat --wake`) keeps the microphone open
and waits for the wake phrase. You don't press anything:

1. Say **"Hey Jarvis"**, then your question, in one go or with a short pause.
   A chime confirms that Jarvis is listening.
2. Recording stops by itself when you finish talking.
3. Jarvis speaks the reply. Say "Hey Jarvis" during the reply to interrupt it
   and ask something else.

Install the speech, voice and wake extras first. The first run downloads the
wake-word model (about 7 MB) and checks its SHA-256 before using it.

```bash
uv sync --extra speech --extra voice --extra wake
jarvis listen
```

How it works:

- **Wake word:** [LiveKit WakeWord](https://github.com/livekit/livekit-wakeword)'s
  `hey_jarvis` model scores the audio every 80 ms on your machine. Its code and
  model weights are Apache-2.0.
- **Double check:** the audio from just before the detection is kept, so the
  transcript includes the wake phrase. If it doesn't contain "Hey Jarvis",
  the turn is dropped. This rejects sound-alikes such as "Hey Travis", which
  the wake-word model alone can confuse.
- **End of speech:** the Silero voice-activity model bundled with
  faster-whisper ends the recording after about one second of silence.

| Option | Default | Use |
|---|---|---|
| `--threshold` | `0.5` | Raise it (for example `0.7`) if Jarvis wakes up when nobody called it. |
| `--wake-model PATH` | bundled | Use your own LiveKit WakeWord `.onnx` model. |
| `-m`, `-e`, `-a` | config | Model, engine and agent, as for `jarvis chat`. |

!!! tip "Use headphones for barge-in"
    Without headphones the microphone also hears Jarvis's own voice. Barge-in
    therefore needs a more confident detection (at least `0.8`) than idle
    listening does, and only the wake phrase interrupts, not any speech.

Audio is processed locally. Nothing leaves your machine except what you
configure, such as a cloud speech-to-text backend.

In the browser and desktop app, the microphone button stops recording by
itself about 1.5 seconds after you stop talking. You can still click it to stop
early.

In the app, **Settings → Speech → Hands-free conversation** is on by default.
Turn on **Speak replies automatically** too to hear the answers. Click the mic
once. From then on, what you say is sent without pressing Send, and the mic
reopens after each reply has been spoken. The conversation ends after 8 seconds
of silence, when you click the mic between turns, or when you stop a reply that
is still being generated. Turn the setting off to review dictation in the text
box before sending it.

While a reply is being read aloud, a **Stop reading** button appears next to
the mic (or press **Esc**). In a hands-free conversation the mic then reopens
right away, so you can interrupt Jarvis and ask something else.

You can also say **"Jarvis, stop"** (or "stop", "wait") while a reply is being
read. When your voice is clearly louder than the reply coming out of the
speakers, playback pauses at once and the app records what you say. If it hears
words of your own, the reply stops. If it was only a cough, noise or the reply's
echo, reading continues. Speech-to-text cannot pick a short command out of a
reply that is still playing, which is why playback pauses first. Turn it off
under **Settings → Speech → Say "Jarvis, stop"**. It works best with headphones.

**Settings → Speech → Spoken language** is English by default. Whisper's
auto-detection can mistake short or accented English for another language and
write the transcript in that script (for example Hindi). Choose your language
there, or pick **Auto-detect**. Clients that send no language use
`[speech] language` from `~/.openjarvis/config.toml`:

```toml
[speech]
language = "en"   # "" = auto-detect
```

## Troubleshooting

**"No running engine found"** -- Make sure Ollama is running. Start it with `ollama serve` or open the Ollama desktop app.

**"Model not found"** -- Pull the model first with `ollama pull <model-name>`. List available models with `ollama list`.

**Slow responses** -- Use a smaller model (`qwen3.5:4b`). Check available memory; models need RAM roughly equal to their parameter count in GB (e.g., 9B model needs ~9 GB).

**Want to add tools later?** -- Switch to the [Code Assistant](code-assistant.md) or [Deep Research](deep-research.md) config. Simple chat is intentionally minimal.

**Browser app not loading** -- Make sure both the backend (`jarvis serve`) and frontend are running. The `./scripts/quickstart.sh` script starts both automatically.
