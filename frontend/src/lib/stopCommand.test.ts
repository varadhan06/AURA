import { describe, expect, it } from 'vitest';
import { isStopCommand } from './stopCommand';

describe('isStopCommand', () => {
  it('accepts "Jarvis, stop" and short variants', () => {
    for (const t of ['Jarvis, stop.', 'Jarvis stop', 'Stop!', 'Hey Jarvis, stop it', 'Shut up', 'Okay, enough.']) {
      expect(isStopCommand(t)).toBe(true);
    }
  });

  it('accepts common mis-spellings of the name', () => {
    expect(isStopCommand('Travis stop')).toBe(true);
  });

  it('ignores ordinary speech and long sentences', () => {
    expect(isStopCommand('What is the weather')).toBe(false);
    expect(isStopCommand('I want you to stop talking about the weather now')).toBe(false);
    expect(isStopCommand('')).toBe(false);
  });

  it('treats a fragment of the reply being read as echo', () => {
    const reply = 'Press stop when the timer rings.';
    expect(isStopCommand('press stop', reply)).toBe(false);
    expect(isStopCommand('Jarvis stop', 'Jarvis stop is a phrase.')).toBe(true);
    expect(isStopCommand('stop', 'Unrelated text here.')).toBe(true);
  });
});
