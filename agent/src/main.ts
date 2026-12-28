// Starts the voice interface: npm start
import { loadApiKey, loadProfile } from "./config.ts";
import { startDemoServer } from "./demo-server.ts";
import { startServer } from "./server.ts";

const apiKey = loadApiKey();
const demo = await startDemoServer();
// On Render or another hosted server there is no desktop screen, and Render terminates HTTPS at its proxy.
const hosted = Boolean(process.env.RENDER || process.env.PUBLIC_URL || process.env.HOST === "0.0.0.0");
// A Render service is open to anyone who has its address. PUBLIC_DEMO=0 brings back the private link.
const open = process.env.PUBLIC_DEMO ? process.env.PUBLIC_DEMO === "1" : Boolean(process.env.RENDER);
const server = await startServer({
  public: open,
  customSites: process.env.PUBLIC_CUSTOM_SITES !== "0",
  apiKey,
  profile: loadProfile(open),
  site: demo.url,
  kanoonToken: process.env.INDIANKANOON_TOKEN,
  port: process.env.PORT ? Number(process.env.PORT) : undefined,
  hostname: process.env.HOST ?? (process.env.RENDER ? "0.0.0.0" : undefined),
  publicUrl: process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL ?? undefined,
  headless: hosted ? true : undefined,
});
console.log(`Open this ${open ? "public" : "private"} link in your browser:\n\n  ${server.url}\n\nPress Ctrl+C to stop.`);

const stop = async () => {
  await server.close();
  await demo.close();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
