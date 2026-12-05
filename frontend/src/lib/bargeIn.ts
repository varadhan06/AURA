// Talking over a reply ("barge-in"). Pure so it can be unit-tested;
// useVoiceStop feeds it microphone levels and transcripts.
import { isStopCommand } from './stopCommand';

export interface BargeInOptions {
  /** Absolute level (RMS 0..1) a voice must reach. */
  minLevel?: number;
  /** ...and how many times louder than the reply's own echo it must be. */
  ratio?: number;
  /** How long it must stay that loud. */
  holdMs?: number;
  /** Time at the start of playback used only to learn the echo level. */
  calibrationMs?: number;
}

export interface BargeInDetector {
  /** True once the user has been talking over the reply for `holdMs`. */
  update(rms: number, nowMs: number): boolean;
  /** Restart, for example after resuming playback. */
  reset(nowMs: number): void;
}

/**
 * Detects the user's voice over the reply's echo. It tracks the echo level
 * (a slow average while nobody interrupts) and fires when the microphone is
 * clearly louder than that for a short while.
 */
export function createBargeInDetector(
  startMs: number,
  { minLevel = 0.03, ratio = 3, holdMs = 200, calibrationMs = 500 }: BargeInOptions = {},
): BargeInDetector {
  let start = startMs;
  let echo = 0;
  let loudSince: number | null = null;
  return {
    reset(nowMs: number) {
      start = nowMs;
      loudSince = null;
    },
    update(rms: number, nowMs: number) {
      if (nowMs - start < calibrationMs) {
        echo = Math.max(echo * 0.9, rms);
        return false;
      }
      const threshold = Math.max(minLevel, echo * ratio);
      if (rms < threshold) {
        loudSince = null;
        echo = echo * 0.97 + rms * 0.03;
        return false;
      }
      loudSince ??= nowMs;
      return nowMs - loudSince >= holdMs;
    },
  };
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

// What Whisper tends to write for noise or silence.
const NOISE = new Set(['you', 'thank', 'thanks', 'uh', 'um', 'hmm', 'mm', 'oh', 'ah', 'bye']);

/**
 * After pausing for a possible interruption: 'stop' if the user said a stop
 * command or other words of their own, 'resume' if the clip held only noise
 * or the reply's own echo.
 */
export function bargeInAction(transcript: string, replyText: string): 'stop' | 'resume' {
  if (isStopCommand(transcript, replyText)) return 'stop';
  const reply = new Set(words(replyText));
  const own = words(transcript).filter((w) => !reply.has(w) && !NOISE.has(w));
  return own.length > 0 ? 'stop' : 'resume';
}
