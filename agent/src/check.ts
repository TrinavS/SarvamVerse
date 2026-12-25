// First-night check of the risky Sarvam parts: npm run check [-- recording.webm]
// One planning call by default. Use PLANS=5 to repeat it.
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { AgentBrowser } from "./browser.ts";
import { loadApiKey, loadProfile } from "./config.ts";
import { startDemoServer } from "./demo-server.ts";
import { sarvamPlanner } from "./planner.ts";
import { SarvamClient } from "./sarvam.ts";

const RUNS = Number(process.env.PLANS ?? 1);
const client = new SarvamClient(loadApiKey(), (stats) => console.log("  ", JSON.stringify(stats)));
let failed = false;
const attempt = async (name: string, run: () => Promise<unknown>) => {
  console.log(name);
  try {
    console.log("   ok:", JSON.stringify(await run()));
  } catch (error) {
    failed = true;
    console.log("   FAILED:", error instanceof Error ? error.message : error);
  }
};

const demo = await startDemoServer();
const browser = await AgentBrowser.open(demo.url, { headless: true });
try {
  const snapshot = await browser.snapshot();
  const request = {
    instruction: "मेरी माँ के लिए यह फ़ॉर्म भर दो", language: "hi-IN", snapshot, history: [], profile: loadProfile(),
  };
  for (let i = 1; i <= RUNS; i++) {
    await attempt(`Plan ${i}/${RUNS}`, () => sarvamPlanner(client)(request, new AbortController().signal));
  }
} finally {
  await browser.close();
  await demo.close();
}

const recording = process.argv[2];
if (recording) {
  await attempt("Transcribe your recording", async () =>
    client.transcribe(new Blob([await readFile(recording)]), basename(recording)));
} else {
  // Synthetic speech only proves the plumbing. Real voices need a real recording.
  await attempt("Speak Hindi, then transcribe it", async () => {
    const audio = await client.speak("मेरी माँ के लिए यह फ़ॉर्म भर दो।", "hi-IN");
    return client.transcribe(new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), "clip.mp3");
  });
}
process.exitCode = failed ? 1 : 0;
