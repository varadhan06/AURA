import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';
import { robotMood, useMicStore, type RobotMood } from '../../lib/robotMood';

const LABELS: Record<RobotMood, string> = {
  idle: 'Jarvis is ready',
  listening: 'Jarvis is listening',
  thinking: 'Jarvis is thinking',
  speaking: 'Jarvis is speaking',
};

/** Current mood from the shared mic, stream and voice-output state. */
export function useRobotMood(): RobotMood {
  const micState = useMicStore((s) => s.state);
  const isStreaming = useAppStore((s) => s.streamState.isStreaming);
  const ttsState = useTtsStore((s) => s.state);
  return robotMood({ micState, isStreaming, ttsState });
}

/**
 * Animated robot: a glossy helmet with a dark visor, glowing eyes, ear rings
 * and a chest core. Colours follow the theme accent; all motion is CSS (see
 * `.robot-face` in index.css) and is disabled for reduced-motion users.
 */
export function RobotFace({ size = 120, mood: moodOverride }: { size?: number; mood?: RobotMood }) {
  const liveMood = useRobotMood();
  const mood = moodOverride ?? liveMood;
  return (
    <div
      className={`robot-face robot-${mood}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={LABELS[mood]}
      title={LABELS[mood]}
    >
      <svg viewBox="0 0 120 120" width={size} height={size}>
        <defs>
          <linearGradient id="robot-helmet" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0%" stopColor="#f2f2f6" />
            <stop offset="45%" stopColor="#b9b9c3" />
            <stop offset="100%" stopColor="#5d5d68" />
          </linearGradient>
          <linearGradient id="robot-metal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4a4a54" />
            <stop offset="100%" stopColor="#1c1c22" />
          </linearGradient>
          <radialGradient id="robot-visor" cx="50%" cy="35%" r="70%">
            <stop offset="0%" stopColor="#1a1620" />
            <stop offset="100%" stopColor="#07060a" />
          </radialGradient>
          <filter id="robot-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Sound waves beside the head while listening */}
        <g className="robot-waves" fill="none" stroke="var(--color-accent)" strokeWidth="2.5" strokeLinecap="round">
          <path className="robot-wave robot-wave-1" d="M9 50 Q3 62 9 74" />
          <path className="robot-wave robot-wave-2" d="M3 44 Q-5 62 3 80" />
          <path className="robot-wave robot-wave-1" d="M111 50 Q117 62 111 74" />
          <path className="robot-wave robot-wave-2" d="M117 44 Q125 62 117 80" />
        </g>

        <g className="robot-body">
          {/* Shoulders and chest */}
          <path d="M26 118 C26 96 40 90 60 90 C80 90 94 96 94 118 Z" fill="url(#robot-metal)" stroke="#6c6c78" strokeWidth="1.5" />
          <rect x="52" y="82" width="16" height="10" rx="3" fill="#2a2a32" />
          <path d="M44 118 C44 104 50 100 60 100 C70 100 76 104 76 118 Z" fill="#b4b4be" />
          <path
            className="robot-core"
            d="M60 103 L66.5 109 L60 116.5 L53.5 109 Z"
            fill="var(--color-accent)"
            filter="url(#robot-glow)"
          />

          {/* Antenna nubs */}
          <line x1="37" y1="22" x2="31" y2="9" stroke="#9a9aa6" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="83" y1="22" x2="89" y2="9" stroke="#9a9aa6" strokeWidth="2.5" strokeLinecap="round" />
          <circle className="robot-antenna" cx="30.5" cy="8" r="2.6" fill="var(--color-accent)" filter="url(#robot-glow)" />
          <circle className="robot-antenna" cx="89.5" cy="8" r="2.6" fill="var(--color-accent)" filter="url(#robot-glow)" />

          {/* Ears */}
          <circle cx="19" cy="60" r="10" fill="#2a2a32" stroke="#8d8d99" strokeWidth="2" />
          <circle cx="101" cy="60" r="10" fill="#2a2a32" stroke="#8d8d99" strokeWidth="2" />
          <circle className="robot-ear-ring" cx="19" cy="60" r="5.5" fill="none" stroke="var(--color-accent)" strokeWidth="2.5" filter="url(#robot-glow)" />
          <circle className="robot-ear-ring" cx="101" cy="60" r="5.5" fill="none" stroke="var(--color-accent)" strokeWidth="2.5" filter="url(#robot-glow)" />

          {/* Helmet */}
          <path
            d="M22 62 C22 30 38 14 60 14 C82 14 98 30 98 62 C98 80 88 90 60 90 C32 90 22 80 22 62 Z"
            fill="url(#robot-helmet)"
            stroke="#3b3b45"
            strokeWidth="1.5"
          />
          <ellipse cx="54" cy="24" rx="20" ry="6" fill="#ffffff" opacity="0.35" />

          {/* Visor */}
          <path
            d="M31 62 C31 42 43 34 60 34 C77 34 89 42 89 62 C89 75 80 82 60 82 C40 82 31 75 31 62 Z"
            fill="url(#robot-visor)"
            stroke="var(--color-accent)"
            strokeOpacity="0.35"
            strokeWidth="1"
          />

          {/* Eyes: happy arcs normally, round and wide while listening */}
          <g className="robot-eyes" filter="url(#robot-glow)">
            <g className="robot-eyes-happy" fill="none" stroke="var(--color-accent)" strokeWidth="5" strokeLinecap="round">
              <path className="robot-eye" d="M40 61 Q48 51 56 61" />
              <path className="robot-eye" d="M64 61 Q72 51 80 61" />
            </g>
            <g className="robot-eyes-open" fill="var(--color-accent)">
              <circle className="robot-eye" cx="48" cy="58" r="6" />
              <circle className="robot-eye" cx="72" cy="58" r="6" />
            </g>
          </g>

          {/* Voice bars, visible only while speaking */}
          <g className="robot-mouth" fill="var(--color-accent)" filter="url(#robot-glow)">
            <rect className="robot-bar robot-bar-0" x="48" y="71" width="3.5" height="4" rx="1.75" />
            <rect className="robot-bar robot-bar-1" x="53.5" y="71" width="3.5" height="4" rx="1.75" />
            <rect className="robot-bar robot-bar-2" x="59" y="71" width="3.5" height="4" rx="1.75" />
            <rect className="robot-bar robot-bar-3" x="64.5" y="71" width="3.5" height="4" rx="1.75" />
            <rect className="robot-bar robot-bar-4" x="70" y="71" width="3.5" height="4" rx="1.75" />
          </g>
        </g>
      </svg>
    </div>
  );
}
