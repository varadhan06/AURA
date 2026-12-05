// Decides when a dictation recording should stop on its own: after the
// speaker has talked and then stayed quiet, or when nothing is said at all.
// Pure (no Web Audio) so it can be unit-tested; useSpeech feeds it RMS levels.

export interface SilenceDetectorOptions {
  /** RMS (0..1) at or above which a sample counts as speech. */
  speechLevel?: number;
  /** RMS below which a sample counts as silence once speech has started. */
  silenceLevel?: number;
  /** Silence after speech that ends the recording. */
  endSilenceMs?: number;
  /** Stop if no speech starts within this time. */
  noSpeechTimeoutMs?: number;
  /** Hard ceiling on one recording. */
  maxDurationMs?: number;
}

export type SilenceDecision = 'continue' | 'stop-after-speech' | 'stop-no-speech';

export interface SilenceDetector {
  update(rms: number, nowMs: number): SilenceDecision;
  readonly heardSpeech: boolean;
}

export function createSilenceDetector(
  startMs: number,
  {
    speechLevel = 0.02,
    silenceLevel = 0.012,
    endSilenceMs = 1500,
    noSpeechTimeoutMs = 8000,
    maxDurationMs = 60000,
  }: SilenceDetectorOptions = {},
): SilenceDetector {
  let heardSpeech = false;
  let quietSince: number | null = null;

  return {
    get heardSpeech() {
      return heardSpeech;
    },
    update(rms: number, nowMs: number): SilenceDecision {
      if (nowMs - startMs >= maxDurationMs) {
        return heardSpeech ? 'stop-after-speech' : 'stop-no-speech';
      }
      if (rms >= speechLevel) {
        heardSpeech = true;
        quietSince = null;
        return 'continue';
      }
      if (!heardSpeech) {
        return nowMs - startMs >= noSpeechTimeoutMs ? 'stop-no-speech' : 'continue';
      }
      // Between the two levels: neither speech nor clear silence; keep the
      // current quiet run going rather than resetting it on breath noise.
      if (rms < silenceLevel || quietSince !== null) {
        quietSince ??= nowMs;
        if (nowMs - quietSince >= endSilenceMs) return 'stop-after-speech';
      }
      return 'continue';
    },
  };
}

/** Root-mean-square level of a block of float samples in -1..1. */
export function rmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}
