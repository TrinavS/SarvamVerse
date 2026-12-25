export type Source = "mic" | "tab";
export type LiveProblem = "mic" | "noTabSound";

/** Opens the microphone or a shared browser tab. Sound goes to onSound in small pieces and is never kept. */
export async function capture(source: Source, onSound: (chunk: ArrayBuffer) => void, onEnd: () => void): Promise<(() => void) | LiveProblem> {
  let stream: MediaStream;
  try {
    stream = source === "mic"
      // Noise removal can erase a voice coming from a phone's speaker.
      ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } })
      : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  } catch {
    return source === "mic" ? "mic" : "noTabSound";
  }
  const [track] = stream.getAudioTracks();
  if (!track) {
    stream.getTracks().forEach((item) => item.stop());
    return "noTabSound";
  }
  const context = new AudioContext();
  let open = true;
  const stop = () => {
    if (!open) return;
    open = false;
    stream.getTracks().forEach((item) => item.stop());
    void context.close();
  };
  try {
    await context.audioWorklet.addModule("/assets/pcm.js");
    const node = new AudioWorkletNode(context, "pcm", { numberOfOutputs: 0 });
    node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => { if (open) onSound(event.data); };
    context.createMediaStreamSource(new MediaStream([track])).connect(node);
  } catch (error) {
    stop();
    throw error;
  }
  // The user can also stop sharing from the browser's own button.
  track.onended = () => { stop(); onEnd(); };
  return stop;
}
