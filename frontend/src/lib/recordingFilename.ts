/**
 * File name whose extension matches what MediaRecorder produced. Safari and the
 * macOS desktop app (WKWebView) record MP4, not WebM; labelling MP4 as `.webm`
 * makes the server's decoder fail with "Invalid data found".
 */
export function recordingFilename(mimeType: string): string {
  const type = mimeType.toLowerCase();
  if (type.includes('mp4') || type.includes('aac') || type.includes('m4a')) return 'recording.mp4';
  if (type.includes('ogg')) return 'recording.ogg';
  if (type.includes('wav')) return 'recording.wav';
  return 'recording.webm';
}
