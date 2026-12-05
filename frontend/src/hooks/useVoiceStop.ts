import { useEffect, useRef } from 'react';
import { transcribeAudio } from '../lib/api';
import { getAudioContext, resumeAudioContext } from '../lib/audioContext';
import { bargeInAction, createBargeInDetector } from '../lib/bargeIn';
import { createSilenceDetector, rmsLevel } from '../lib/silenceDetector';
import { useTtsStore } from '../lib/tts';
import { encodeWav } from '../lib/wav';

export interface UseVoiceStopOptions {
  /** Listen only while this is true (a reply is being read aloud). */
  active: boolean;
  /** Text of the reply being read, used to recognise its echo. */
  spokenText: string;
  /** ISO 639-1 language for speech-to-text; '' = auto-detect. */
  language: string;
  onStop: () => void;
}

const BUFFER_SIZE = 2048;
// Audio kept from just before the interruption was detected.
const PREROLL_MS = 150;

/**
 * Talk over a reply to stop it ("Jarvis, stop").
 *
 * Speech-to-text cannot pick a short command out of the reply playing at the
 * same time, so this works in two steps: when the microphone is clearly louder
 * than the reply's echo, playback pauses at once; what the user says is then
 * recorded without the reply in the way and transcribed. Words of their own
 * stop the reply; noise or echo lets it continue.
 */
export function useVoiceStop({ active, spokenText, language, onStop }: UseVoiceStopOptions) {
  const latest = useRef({ spokenText, language, onStop });
  latest.current = { spokenText, language, onStop };

  useEffect(() => {
    if (!active || !navigator.mediaDevices?.getUserMedia) return;
    const context = getAudioContext();
    if (!context) return;
    resumeAudioContext();

    let cancelled = false;
    let stream: MediaStream | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let processor: ScriptProcessorNode | null = null;
    let sink: GainNode | null = null;

    const rate = context.sampleRate;
    const prerollBlocks = Math.max(1, Math.ceil((PREROLL_MS / 1000) * rate / BUFFER_SIZE));
    const recent: Float32Array[] = [];
    let mode: 'watch' | 'capture' | 'decide' = 'watch';
    let captured: Float32Array[] = [];
    let barge = createBargeInDetector(performance.now());
    let silence = createSilenceDetector(0);

    const finishCapture = async () => {
      mode = 'decide';
      const clip = encodeWav(captured, rate);
      captured = [];
      let action: 'stop' | 'resume' = 'resume';
      try {
        const { text } = await transcribeAudio(clip, 'interrupt.wav', {
          hotwords: 'Jarvis stop',
          language: latest.current.language || undefined,
        });
        action = bargeInAction(text, latest.current.spokenText);
      } catch {
        // Could not tell: the user did talk over the reply, so stop it.
        action = 'stop';
      }
      if (cancelled) return;
      if (action === 'stop') {
        latest.current.onStop();
        return;
      }
      useTtsStore.getState().resumePlayback();
      barge = createBargeInDetector(performance.now());
      mode = 'watch';
    };

    const onAudio = (event: AudioProcessingEvent) => {
      if (cancelled || mode === 'decide') return;
      const block = new Float32Array(event.inputBuffer.getChannelData(0));
      const level = rmsLevel(block);
      const now = performance.now();
      if (mode === 'watch') {
        recent.push(block);
        if (recent.length > prerollBlocks) recent.shift();
        if (!barge.update(level, now)) return;
        // Pause first, so the rest of the command is recorded without the reply.
        if (!useTtsStore.getState().pausePlayback()) return;
        mode = 'capture';
        captured = [...recent];
        recent.length = 0;
        silence = createSilenceDetector(now, {
          speechLevel: 0.025,
          silenceLevel: 0.015,
          endSilenceMs: 700,
          noSpeechTimeoutMs: 1200,
          maxDurationMs: 4000,
        });
        silence.update(level, now);
        return;
      }
      captured.push(block);
      if (silence.update(level, now) !== 'continue') void finishCapture();
    };

    navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        source = context.createMediaStreamSource(s);
        processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);
        processor.onaudioprocess = onAudio;
        // A processor only runs when connected to the output; keep it silent.
        sink = context.createGain();
        sink.gain.value = 0;
        source.connect(processor);
        processor.connect(sink);
        sink.connect(context.destination);
      })
      .catch(() => {
        // No mic permission: Stop reading / Esc still work.
      });

    return () => {
      cancelled = true;
      if (processor) processor.onaudioprocess = null;
      source?.disconnect();
      processor?.disconnect();
      sink?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active]);
}
