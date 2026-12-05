// Recognises a spoken "Jarvis, stop" while a reply is being read aloud.
// Pure so it can be unit-tested; useVoiceStop feeds it transcripts.

const STOP_WORDS = new Set(['stop', 'quiet', 'enough', 'cancel', 'pause', 'silence']);
// Whisper often spells the name differently, especially with an accent.
const NAME_WORDS = new Set(['jarvis', 'jervis', 'jarvas', 'travis', 'service']);
const MAX_COMMAND_WORDS = 5;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * True when `transcript` is a short stop command such as "Jarvis, stop",
 * "stop", or "shut up".
 *
 * The microphone also hears the reply being played, so a transcript that is
 * just a piece of `spokenText` is treated as echo, unless it names Jarvis
 * (replies rarely say "Jarvis stop").
 */
export function isStopCommand(transcript: string, spokenText = ''): boolean {
  const heard = words(transcript);
  if (heard.length === 0 || heard.length > MAX_COMMAND_WORDS) return false;
  const joined = heard.join(' ');
  const hasStop = heard.some((w) => STOP_WORDS.has(w)) || joined.includes('shut up');
  if (!hasStop) return false;
  if (heard.some((w) => NAME_WORDS.has(w))) return true;
  const reply = ` ${words(spokenText).join(' ')} `;
  return !reply.includes(` ${joined} `);
}
