import { Search, Globe, ExternalLink, FileText, Terminal, Layers, AudioLines } from 'lucide-react';
import { RobotFace, useRobotMood } from '../Robot/RobotFace';
import type { RobotMood } from '../../lib/robotMood';
import { useAppStore } from '../../lib/store';

/** Event InputArea listens for to fill in the message box. */
export const PREFILL_EVENT = 'jarvis-prefill';
export interface PrefillDetail {
  text: string;
}

export function prefillComposer(text: string): void {
  window.dispatchEvent(new CustomEvent<PrefillDetail>(PREFILL_EVENT, { detail: { text } }));
}

const STATUS: Record<RobotMood, string> = {
  idle: 'Ready',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking',
};

/** Pill showing what Jarvis is doing right now. */
export function StatusPill() {
  const mood = useRobotMood();
  return (
    <div className={`jarvis-status-pill mood-${mood}`} role="status" aria-live="polite">
      <AudioLines size={16} className="jarvis-status-icon" />
      {STATUS[mood]}
    </div>
  );
}

/** Rotating HUD rings around the robot face. */
function HudRing({ size = 280 }: { size?: number }) {
  const ticks = Array.from({ length: 60 }, (_, i) => i);
  return (
    <div className="hud-ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" width={size} height={size} aria-hidden="true">
        <defs>
          <radialGradient id="ring-core" cx="50%" cy="50%" r="50%">
            <stop offset="55%" stopColor="var(--color-accent)" stopOpacity="0" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.18" />
          </radialGradient>
          <filter id="ring-glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx="100" cy="100" r="96" fill="url(#ring-core)" />
        {/* Outer bright arcs */}
        <g className="hud-ring-spin-slow" filter="url(#ring-glow)">
          <circle cx="100" cy="100" r="94" fill="none" stroke="var(--color-accent)" strokeWidth="2.5"
            strokeDasharray="150 60 40 340" strokeLinecap="round" />
        </g>
        <circle cx="100" cy="100" r="88" fill="none" stroke="var(--color-accent)" strokeOpacity="0.25" strokeWidth="1" />
        {/* Tick marks */}
        <g className="hud-ring-spin-rev">
          {ticks.map((i) => (
            <line key={i} x1="100" y1="16" x2="100" y2={i % 5 === 0 ? 22 : 19}
              stroke="var(--color-accent)" strokeOpacity={i % 5 === 0 ? 0.7 : 0.3} strokeWidth="1"
              transform={`rotate(${i * 6} 100 100)`} />
          ))}
        </g>
        {/* Inner arcs */}
        <g className="hud-ring-spin-fast" filter="url(#ring-glow)">
          <circle cx="100" cy="100" r="74" fill="none" stroke="var(--color-accent)" strokeWidth="1.5"
            strokeOpacity="0.8" strokeDasharray="60 30 120 255" />
        </g>
        <circle cx="100" cy="100" r="68" fill="none" stroke="var(--color-accent)" strokeOpacity="0.18" strokeWidth="1" />
      </svg>
      <div className="hud-ring-face">
        <RobotFace size={Math.round(size * 0.56)} />
      </div>
    </div>
  );
}

const BAR_COUNT = 72;

/** Waveform that grows while Jarvis listens or speaks. */
export function Waveform() {
  const mood = useRobotMood();
  return (
    <div className={`jarvis-waveform mood-${mood}`} aria-hidden="true">
      {Array.from({ length: BAR_COUNT }, (_, i) => {
        const x = i / (BAR_COUNT - 1);
        // Tall in the middle, fading to dots at the ends.
        const envelope = Math.pow(Math.sin(Math.PI * x), 1.6);
        const height = 6 + envelope * (40 + 30 * Math.abs(Math.sin(i * 1.7)));
        return (
          <span
            key={i}
            className="jarvis-wave-bar"
            style={{
              height,
              animationDelay: `${-((i * 97) % 1000) / 1000}s`,
              opacity: 0.35 + envelope * 0.65,
            }}
          />
        );
      })}
    </div>
  );
}

const QUICK_ACTIONS = [
  { id: 'research', label: 'Deep Research', icon: Search, text: '' },
  { id: 'web', label: 'Web Search', icon: Globe, text: 'Search the web for ' },
  { id: 'url', label: 'Open URL', icon: ExternalLink, text: 'Open this page and summarize it: https://' },
  { id: 'file', label: 'File Analysis', icon: FileText, text: 'Analyze this file: ' },
  { id: 'command', label: 'Run Command', icon: Terminal, text: 'Run this shell command and explain the output: ' },
  { id: 'automate', label: 'Automate Task', icon: Layers, text: 'Automate this task step by step: ' },
] as const;

function QuickActions() {
  const deepResearch = useAppStore((s) => s.deepResearch);
  const setDeepResearch = useAppStore((s) => s.setDeepResearch);
  return (
    <div className="jarvis-actions">
      {QUICK_ACTIONS.map((action) => {
        const active = action.id === 'research' && deepResearch;
        return (
          <button
            key={action.id}
            type="button"
            className={`jarvis-action ${active ? 'is-active' : ''}`}
            aria-pressed={action.id === 'research' ? deepResearch : undefined}
            onClick={() => {
              if (action.id === 'research') {
                setDeepResearch(!deepResearch);
                prefillComposer('');
              } else {
                prefillComposer(action.text);
              }
            }}
          >
            <action.icon size={26} strokeWidth={1.6} className="jarvis-action-icon" />
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
}


/** Home screen of a new chat. */
export function Hero() {
  return (
    <div className="jarvis-hero">
      <div className="jarvis-hero-top">
        <HudRing />
        <div className="jarvis-hero-text">
          <h1 className="jarvis-hello">Hello.</h1>
          <p className="jarvis-subtitle">How can I help you today?</p>
          <Waveform />
        </div>
      </div>
      <QuickActions />
    </div>
  );
}
