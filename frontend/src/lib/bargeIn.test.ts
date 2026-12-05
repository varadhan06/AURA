import { describe, expect, it } from 'vitest';
import { bargeInAction, createBargeInDetector } from './bargeIn';

function feed(levels: number[], stepMs = 50) {
  const d = createBargeInDetector(0);
  return levels.map((rms, i) => d.update(rms, i * stepMs));
}

describe('createBargeInDetector', () => {
  it('ignores the steady echo of the reply', () => {
    const fired = feed(Array(60).fill(0.02));
    expect(fired.some(Boolean)).toBe(false);
  });

  it('fires when a voice is much louder than the echo for a while', () => {
    const levels = [...Array(20).fill(0.02), ...Array(6).fill(0.15)];
    const fired = feed(levels);
    expect(fired.slice(0, 20).some(Boolean)).toBe(false);
    expect(fired[fired.length - 1]).toBe(true);
  });

  it('ignores a short click or bump', () => {
    const levels = [...Array(20).fill(0.02), 0.3, 0.3, ...Array(10).fill(0.02)];
    expect(feed(levels).some(Boolean)).toBe(false);
  });

  it('needs a minimum level even in a silent room', () => {
    const levels = [...Array(20).fill(0.001), ...Array(10).fill(0.01)];
    expect(feed(levels).some(Boolean)).toBe(false);
  });
});

describe('bargeInAction', () => {
  const reply = 'The weather today will be sunny with a high of 24 degrees.';

  it('stops for a stop command, however it is transcribed', () => {
    expect(bargeInAction('Jarvis, stop.', reply)).toBe('stop');
    expect(bargeInAction('talking.', reply)).toBe('stop');
    expect(bargeInAction('Wait a second', reply)).toBe('stop');
  });

  it('resumes when the clip held only noise or the reply itself', () => {
    expect(bargeInAction('', reply)).toBe('resume');
    expect(bargeInAction(' Thank you.', reply)).toBe('resume');
    expect(bargeInAction('the weather today', reply)).toBe('resume');
  });
});
