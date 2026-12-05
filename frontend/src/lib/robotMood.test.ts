import { describe, expect, it } from 'vitest';
import { robotMood } from './robotMood';

describe('robotMood', () => {
  it('is idle when nothing is happening', () => {
    expect(robotMood({ micState: 'idle', isStreaming: false, ttsState: 'idle' })).toBe('idle');
  });

  it('listens while recording', () => {
    expect(robotMood({ micState: 'recording', isStreaming: false, ttsState: 'idle' })).toBe('listening');
  });

  it('thinks while transcribing, generating, or preparing speech', () => {
    expect(robotMood({ micState: 'transcribing', isStreaming: false, ttsState: 'idle' })).toBe('thinking');
    expect(robotMood({ micState: 'idle', isStreaming: true, ttsState: 'idle' })).toBe('thinking');
    expect(robotMood({ micState: 'idle', isStreaming: false, ttsState: 'loading' })).toBe('thinking');
  });

  it('speaking takes priority', () => {
    expect(robotMood({ micState: 'recording', isStreaming: true, ttsState: 'speaking' })).toBe('speaking');
  });
});
