// Runs one typed instruction: npm run task -- "Fill this form for my mother" [url]
import { createInterface } from "node:readline/promises";
import { runTask } from "./agent.ts";
import { AgentBrowser } from "./browser.ts";
import { loadApiKey, loadProfile } from "./config.ts";
import { startDemoServer } from "./demo-server.ts";
import { sarvamPlanner } from "./planner.ts";
import { sarvamRequestCheck } from "./request.ts";
import { parseReply } from "./safety.ts";
import { SarvamClient, type CallStats } from "./sarvam.ts";

const [instruction, url] = process.argv.slice(2);
if (!instruction) {
  console.error('Usage: npm run task -- "what to do" [url]');
  process.exit(1);
}

const calls: CallStats[] = [];
const client = new SarvamClient(loadApiKey(), (stats) => calls.push(stats));
const cancel = new AbortController();
const terminal = createInterface({ input: process.stdin, output: process.stdout });
terminal.on("SIGINT", () => cancel.abort());
// Without this, a closed terminal would leave a question waiting forever.
terminal.on("close", () => cancel.abort());
const demo = url ? null : await startDemoServer();
const browser = await AgentBrowser.open(url ?? demo!.url);

try {
  const result = await runTask({
    instruction,
    language: "en-IN",
    surface: browser,
    checkRequest: sarvamRequestCheck(client),
    planner: sarvamPlanner(client),
    profile: loadProfile(),
    signal: cancel.signal,
    user: {
      async approve({ site, action, reason, values }) {
        console.log(`\n${action} on ${site}\n${reason}`);
        for (const { label, value } of values) console.log(`  ${label}: ${value || "(empty)"}`);
        for (;;) {
          const reply = parseReply(await terminal.question("Go ahead? (yes/no) ", { signal: cancel.signal }));
          if (reply !== "unclear") return reply === "yes";
          console.log("Please answer yes or no.");
        }
      },
      ask: (question) => terminal.question(`\n${question}\n> `, { signal: cancel.signal }),
      onStep: ({ text, ok }) => console.log(`${ok ? "✓" : "✗"} ${text}`),
    },
  });
  console.log(`\n${result.status}: ${result.summary}`);
  const total = (key: "ms" | "inputTokens" | "cachedTokens" | "outputTokens") =>
    calls.reduce((sum, call) => sum + call[key], 0);
  console.log(`${result.modelCalls} model calls, ${total("ms")} ms, ${total("inputTokens")} tokens in ` +
    `(${total("cachedTokens")} cached), ${total("outputTokens")} out`);
  if (result.status !== "completed") process.exitCode = 1;
} finally {
  terminal.close();
  await browser.close();
  await demo?.close();
}
