import { describe, expect, it } from 'vitest';
import { createSilenceDetector, rmsLevel } from './silenceDetector';

const SPEECH = 0.1;
const QUIET = 0.001;
const BREATH = 0.015; // between the silence and speech levels

/** Feed a level every 50 ms from `fromMs` until a stop or `untilMs`. */
function run(
  detector: ReturnType<typeof createSilenceDetector>,
  level: number,
  fromMs: number,
  untilMs: number,
): { decision: string; atMs: number } {
  for (let t = fromMs; t <= untilMs; t += 50) {
    const decision = detector.update(level, t);
    if (decision !== 'continue') return { decision, atMs: t };
  }
  return { decision: 'continue', atMs: untilMs };
}

describe('createSilenceDetector', () => {
  it('stops 1.5 s after the speaker goes quiet', () => {
    const d = createSilenceDetector(0);
    expect(run(d, SPEECH, 0, 2000).decision).toBe('continue');

    const result = run(d, QUIET, 2050, 10000);

    expect(result.decision).toBe('stop-after-speech');
    expect(result.atMs).toBe(2050 + 1500);
    expect(d.heardSpeech).toBe(true);
  });

  it('keeps recording through a short pause mid-sentence', () => {
    const d = createSilenceDetector(0);
    run(d, SPEECH, 0, 1000);
    expect(run(d, QUIET, 1050, 2000).decision).toBe('continue'); // < 1.5 s
    expect(run(d, SPEECH, 2050, 3000).decision).toBe('continue');

    expect(run(d, QUIET, 3050, 10000)).toEqual({ decision: 'stop-after-speech', atMs: 4550 });
  });

  it('does not let breath noise reset an ongoing quiet run', () => {
    const d = createSilenceDetector(0);
    run(d, SPEECH, 0, 1000);
    run(d, QUIET, 1050, 1500);

    expect(run(d, BREATH, 1550, 10000)).toEqual({ decision: 'stop-after-speech', atMs: 2550 });
  });

  it('gives up when nothing is said', () => {
    const d = createSilenceDetector(0, { noSpeechTimeoutMs: 8000 });

    expect(run(d, QUIET, 0, 20000)).toEqual({ decision: 'stop-no-speech', atMs: 8000 });
    expect(d.heardSpeech).toBe(false);
  });

  it('caps a single recording', () => {
    const d = createSilenceDetector(0, { maxDurationMs: 5000 });

    expect(run(d, SPEECH, 0, 20000)).toEqual({ decision: 'stop-after-speech', atMs: 5000 });
  });
});

describe('rmsLevel', () => {
  it('measures the signal level', () => {
    expect(rmsLevel(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rmsLevel(new Float32Array(0))).toBe(0);
  });
});
