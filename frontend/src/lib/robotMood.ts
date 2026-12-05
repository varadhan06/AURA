import { create } from 'zustand';
import type { TtsState } from './tts';

export type MicState = 'idle' | 'recording' | 'transcribing';
export type RobotMood = 'idle' | 'listening' | 'thinking' | 'speaking';

/** Microphone state, shared so the robot face can follow it. */
export const useMicStore = create<{ state: MicState; setState: (s: MicState) => void }>((set) => ({
  state: 'idle',
  setState: (state) => set({ state }),
}));

/** What the robot face should show; speaking wins, then listening, then thinking. */
export function robotMood({
  micState,
  isStreaming,
  ttsState,
}: {
  micState: MicState;
  isStreaming: boolean;
  ttsState: TtsState;
}): RobotMood {
  if (ttsState === 'speaking') return 'speaking';
  if (micState === 'recording') return 'listening';
  if (micState === 'transcribing' || isStreaming || ttsState === 'loading') return 'thinking';
  return 'idle';
}
