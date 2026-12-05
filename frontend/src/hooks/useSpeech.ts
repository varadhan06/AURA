import { useState, useCallback, useRef, useEffect } from 'react';
import { transcribeAudio, fetchSpeechHealth } from '../lib/api';
import { useAppStore } from '../lib/store';
import { recordingFilename } from '../lib/recordingFilename';
import { getAudioContext, resumeAudioContext } from '../lib/audioContext';
import { createSilenceDetector, rmsLevel } from '../lib/silenceDetector';

export type SpeechState = 'idle' | 'recording' | 'transcribing';

export interface UseSpeechOptions {
  /**
   * Called with the transcript when recording stops by itself because the
   * speaker went quiet. A manual stop still resolves `stopRecording()` instead.
   */
  onAutoStop?: (text: string) => void;
  /**
   * Called when recording ends because nothing was said. Without it, the hook
   * reports an error instead.
   */
  onNoSpeech?: () => void;
}

interface LevelMonitor {
  source: MediaStreamAudioSourceNode;
  timer: number;
}

const LEVEL_POLL_MS = 50;
// Ask the recorder for data this often, so a short clip is never empty.
const RECORDER_TIMESLICE_MS = 250;
// Smaller blobs hold only a container header, which the decoder rejects.
const MIN_AUDIO_BYTES = 1024;


export function useSpeech({ onAutoStop, onNoSpeech }: UseSpeechOptions = {}) {
  const [state, setState] = useState<SpeechState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const monitorRef = useRef<LevelMonitor | null>(null);
  const onAutoStopRef = useRef(onAutoStop);
  onAutoStopRef.current = onAutoStop;
  const onNoSpeechRef = useRef(onNoSpeech);
  onNoSpeechRef.current = onNoSpeech;
  const language = useAppStore((s) => s.settings.speechLanguage);
  const languageRef = useRef(language);
  languageRef.current = language;

  // Check if speech backend is available on mount
  useEffect(() => {
    fetchSpeechHealth()
      .then((health) => setAvailable(health.available))
      .catch(() => setAvailable(false));
  }, []);

  const stopMonitor = useCallback(() => {
    const monitor = monitorRef.current;
    monitorRef.current = null;
    if (!monitor) return;
    window.clearInterval(monitor.timer);
    monitor.source.disconnect();
  }, []);

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  // Release the microphone if the component unmounts mid-recording.
  useEffect(
    () => () => {
      stopMonitor();
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state === 'recording') {
        recorder.onstop = null;
        recorder.stop();
      }
      releaseStream();
    },
    [stopMonitor, releaseStream],
  );

  const stopRecording = useCallback(async (): Promise<string> => {
    stopMonitor();
    return new Promise((resolve, reject) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state !== 'recording') {
        reject(new Error('Not recording'));
        return;
      }

      recorder.onstop = async () => {
        setState('transcribing');
        releaseStream();

        const mimeType = recorder.mimeType || chunksRef.current[0]?.type || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];

        if (blob.size < MIN_AUDIO_BYTES) {
          // Stopped before any audio was captured: treat it as silence.
          setState('idle');
          resolve('');
          return;
        }

        try {
          const result = await transcribeAudio(blob, recordingFilename(mimeType), {
            language: languageRef.current || undefined,
          });
          setState('idle');
          resolve(result.text);
        } catch (err) {
          setState('idle');
          const msg = err instanceof Error ? err.message : 'Transcription failed';
          setError(msg);
          reject(err);
        }
      };

      recorder.stop();
    });
  }, [stopMonitor, releaseStream]);

  /** Stop without transcribing (nothing was said). */
  const cancelRecording = useCallback(() => {
    stopMonitor();
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state !== 'recording') return;
    recorder.onstop = () => {
      releaseStream();
      chunksRef.current = [];
      setState('idle');
    };
    recorder.stop();
  }, [stopMonitor, releaseStream]);

  const startLevelMonitor = useCallback(
    (stream: MediaStream) => {
      // Shared app-wide: later hands-free turns start without a click, and
      // browsers may refuse to start a *new* audio context then.
      const context = getAudioContext();
      if (!context) return; // No Web Audio: the user stops manually as before.
      resumeAudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      const source = context.createMediaStreamSource(stream);
      source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const detector = createSilenceDetector(performance.now());

      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const decision = detector.update(rmsLevel(samples), performance.now());
        if (decision === 'continue') return;
        if (decision === 'stop-no-speech') {
          cancelRecording();
          if (onNoSpeechRef.current) onNoSpeechRef.current();
          else setError('No speech detected — click the mic and try again');
          return;
        }
        stopRecording()
          .then((text) => onAutoStopRef.current?.(text))
          .catch(() => {
            // Error is captured in state by stopRecording
          });
      }, LEVEL_POLL_MS);
      monitorRef.current = { source, timer };
    },
    [cancelRecording, stopRecording],
  );

  const startRecording = useCallback(async (): Promise<void> => {
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone not supported in this browser');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.start(RECORDER_TIMESLICE_MS);
      mediaRecorderRef.current = recorder;
      setState('recording');

      try {
        startLevelMonitor(stream);
      } catch {
        // Auto-stop is a convenience; recording still works without it.
        stopMonitor();
      }
    } catch (err) {
      setError('Microphone access denied');
      setState('idle');
    }
  }, [startLevelMonitor, stopMonitor]);

  return {
    state,
    error,
    available,
    startRecording,
    stopRecording,
    isRecording: state === 'recording',
    isTranscribing: state === 'transcribing',
  };
}
