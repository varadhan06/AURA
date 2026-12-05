import { describe, expect, it } from 'vitest';
import { handsFreeNextStep } from './handsFree';

describe('handsFreeNextStep', () => {
  it('waits while the reply is still streaming', () => {
    expect(
      handsFreeNextStep({ isStreaming: true, expectSpeech: true, ttsState: 'idle', sawSpeech: false }),
    ).toBe('wait');
  });

  it('listens right away when replies are not read aloud', () => {
    expect(
      handsFreeNextStep({ isStreaming: false, expectSpeech: false, ttsState: 'idle', sawSpeech: false }),
    ).toBe('listen');
  });

  it('waits while the reply is being synthesized or spoken', () => {
    for (const ttsState of ['loading', 'speaking'] as const) {
      expect(
        handsFreeNextStep({ isStreaming: false, expectSpeech: true, ttsState, sawSpeech: true }),
      ).toBe('wait');
    }
  });

  it('listens once the spoken reply has finished', () => {
    expect(
      handsFreeNextStep({ isStreaming: false, expectSpeech: true, ttsState: 'idle', sawSpeech: true }),
    ).toBe('listen');
  });

  it('gives autoplay a moment to start before listening', () => {
    expect(
      handsFreeNextStep({ isStreaming: false, expectSpeech: true, ttsState: 'idle', sawSpeech: false }),
    ).toBe('wait-for-speech-start');
  });
});
