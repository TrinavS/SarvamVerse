// Starts the voice interface: npm start
import { loadApiKey, loadProfile } from "./config.ts";
import { startDemoServer } from "./demo-server.ts";
import { startServer } from "./server.ts";

const apiKey = loadApiKey();
const demo = await startDemoServer();
const server = await startServer({ apiKey, profile: loadProfile(), site: demo.url, kanoonToken: process.env.INDIANKANOON_TOKEN });
console.log(`Open this private link in your browser:\n\n  ${server.url}\n\nPress Ctrl+C to stop.`);

process.once("SIGINT", async () => {
  await server.close();
  await demo.close();
});
