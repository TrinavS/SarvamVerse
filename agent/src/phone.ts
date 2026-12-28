// Legal screens for a phone on the same Wi-Fi: npm run phone
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { loadApiKey } from "./config.ts";
import { startServer } from "./server.ts";

const apiKey = loadApiKey();
const address = process.env.PHONE_ADDRESS ?? Object.values(networkInterfaces()).flat()
  .find((net) => net && net.family === "IPv4" && !net.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(net.address))?.address;
if (!address) throw new Error("No local network address found. Connect to Wi-Fi, or set PHONE_ADDRESS.");

// Phones only allow the microphone over HTTPS. This certificate is made for this run and then deleted.
const folder = mkdtempSync(join(tmpdir(), "sarvamverse-cert-"));
let key: string, cert: string;
try {
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "2",
    "-subj", "/CN=SarvamVerse", "-addext", `subjectAltName=IP:${address}`, "-keyout", join(folder, "key.pem"), "-out", join(folder, "cert.pem")], { stdio: "ignore" });
  [key, cert] = [readFileSync(join(folder, "key.pem"), "utf8"), readFileSync(join(folder, "cert.pem"), "utf8")];
} finally {
  rmSync(folder, { recursive: true, force: true });
}

const server = await startServer({ apiKey, profile: {}, site: "http://127.0.0.1:9/", lan: { address, key, cert }, port: Number(process.env.PORT ?? 8443), kanoonToken: process.env.INDIANKANOON_TOKEN });
console.log(`Open this private link on your phone, on the same Wi-Fi:\n\n  ${server.url}\n
The phone will warn about the certificate, because this computer made it. Accept it only on your own network.
Anyone with the link can use your Sarvam key while this runs. Press Ctrl+C to stop.`);
process.once("SIGINT", async () => { await server.close(); });
