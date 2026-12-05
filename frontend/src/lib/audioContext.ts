// One AudioContext for the whole app. Browsers (and the macOS WKWebView) only
// let an audio context run if it was created or resumed during a user gesture,
// so it is unlocked on the first click or key press and then reused by
// features that start without a click, such as listening during a reply.

let shared: AudioContext | null = null;
let unlockInstalled = false;

function audioContextClass(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

/** The shared context, created on first use; null without Web Audio. */
export function getAudioContext(): AudioContext | null {
  if (shared && shared.state !== 'closed') return shared;
  const Ctx = audioContextClass();
  if (!Ctx) return null;
  shared = new Ctx();
  return shared;
}

/** Resume the shared context if a browser suspended it. */
export function resumeAudioContext(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {});
}

/** Create/resume the context on the next user gestures. Safe to call twice. */
export function installAudioUnlock(): void {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  const unlock = () => resumeAudioContext();
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
}
