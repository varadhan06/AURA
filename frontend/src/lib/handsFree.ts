// When to reopen the microphone during a hands-free conversation.
//
// After a voice message is sent, the reply streams in and -- if "Speak replies
// automatically" is on -- is read aloud. The mic must reopen only after both
// have finished, otherwise it records the assistant's own voice.

import type { TtsState } from './tts';

export interface HandsFreeInputs {
  /** The reply is still being generated. */
  isStreaming: boolean;
  /** Autoplay is on and a voice backend is (or may be) available. */
  expectSpeech: boolean;
  ttsState: TtsState;
  /** Autoplay has started (loading or speaking) for this reply. */
  sawSpeech: boolean;
}

export type HandsFreeStep =
  /** Keep waiting for the reply or for playback to finish. */
  | 'wait'
  /** Reply done; give autoplay a moment to start before listening anyway. */
  | 'wait-for-speech-start'
  /** Reopen the microphone now. */
  | 'listen';

/** How long to wait for autoplay to begin before listening regardless. */
export const SPEECH_START_GRACE_MS = 5000;

export function handsFreeNextStep({
  isStreaming,
  expectSpeech,
  ttsState,
  sawSpeech,
}: HandsFreeInputs): HandsFreeStep {
  if (isStreaming) return 'wait';
  if (!expectSpeech) return 'listen';
  if (ttsState !== 'idle') return 'wait';
  return sawSpeech ? 'listen' : 'wait-for-speech-start';
}
