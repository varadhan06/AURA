import { describe, expect, it } from 'vitest';
import { recordingFilename } from './recordingFilename';

describe('recordingFilename', () => {
  it('labels Safari / WKWebView MP4 recordings as .mp4', () => {
    expect(recordingFilename('audio/mp4')).toBe('recording.mp4');
    expect(recordingFilename('audio/mp4;codecs=mp4a.40.2')).toBe('recording.mp4');
  });

  it('keeps WebM for Chromium recordings', () => {
    expect(recordingFilename('audio/webm;codecs=opus')).toBe('recording.webm');
  });

  it('handles Ogg and unknown types', () => {
    expect(recordingFilename('audio/ogg;codecs=opus')).toBe('recording.ogg');
    expect(recordingFilename('')).toBe('recording.webm');
  });
});
