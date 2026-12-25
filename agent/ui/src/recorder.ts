/** Sarvam's quick speech endpoint accepts up to 30 seconds. */
const MAX_MS = 28_000;
const MIN_MS = 350;

export type Recording = { audio: string } | { error: "short" | "mic" };

/**
 * Opens the microphone, which can take a moment, then calls onStart once it is recording.
 * Call stop() to finish; the limit also finishes it.
 */
export function record(onStart: () => void): { stop: () => void; result: Promise<Recording> } {
  let stop = () => {};
  const released = new Promise<void>((resolve) => { stop = resolve; });
  return { stop, result: run(released, onStart) };
}

async function run(released: Promise<void>, onStart: () => void): Promise<Recording> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true } });
  } catch {
    return { error: "mic" };
  }
  try {
    const recorder = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
    const started = performance.now();
    recorder.onstart = onStart;
    recorder.start();
    let limit = 0;
    await Promise.race([released, new Promise((resolve) => { limit = window.setTimeout(resolve, MAX_MS); })]);
    clearTimeout(limit);
    recorder.stop();
    await stopped;
    if (performance.now() - started < MIN_MS) return { error: "short" };
    return { audio: await toBase64(new Blob(chunks)) };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
