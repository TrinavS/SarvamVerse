import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { WebSocketServer, type WebSocket } from "ws";
import type { Desktop } from "../src/desktop.ts";
import { readDocument } from "../src/legal/document.ts";
import { startServer } from "../src/server.ts";
import { fake } from "./fake-sarvam.ts";

// The legal screens in a real browser, with stand-ins for every Sarvam service.
const POLICY = fileURLToPath(new URL("../samples/policy.pdf", import.meta.url));
const signal = AbortSignal.timeout(60_000);
const claim = (line: number, verdict: string, quote: string, note = "note") =>
  ({ line, meaning: "meaning", same_subject: true, quote, clause: 0, verdict, claim: "claim", note });

const work = await mkdtemp(join(tmpdir(), "legal-test-"));
let chrome: Browser;
let live: WebSocketServer;
let liveUrl = "";
let connections: { socket: WebSocket; bytes: number }[] = [];
before(async () => {
  chrome = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  live = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((resolve) => live.once("listening", resolve));
  liveUrl = `ws://127.0.0.1:${(live.address() as AddressInfo).port}`;
  live.on("connection", (socket, request) => {
    assert.equal(request.headers["api-subscription-key"], "test");
    const connection = { socket, bytes: 0 };
    connections.push(connection);
    socket.send(JSON.stringify({ event: "session.begin" }));
    socket.on("message", (data, isBinary) => {
      if (isBinary) connection.bytes += (data as Buffer).length;
      else if (JSON.parse(String(data)).event === "end") socket.send(JSON.stringify({ event: "session.end" }));
    });
  });
});
after(async () => {
  await chrome.close();
  live.close();
  await rm(work, { recursive: true });
});

async function withApp(sarvam: ReturnType<typeof fake>, run: (page: Page, launched: string[][]) => Promise<void>) {
  connections = [];
  const launched: string[][] = [];
  const desktop: Desktop = {
    open: async () => {}, read: async () => [], press: async () => {}, close: () => {},
    launch: async (command, args) => { launched.push([command, ...args]); },
  };
  const server = await startServer({
    apiKey: "test", profile: {}, site: "http://127.0.0.1:9/", headless: true, fetchFn: sarvam.fetchFn, desktop, liveUrl, legalFolder: join(work, "out"),
  });
  const page = await chrome.newPage();
  page.setDefaultTimeout(8_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url);
    await page.getByRole("button", { name: "English" }).click();
    await run(page, launched);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await server.close();
  }
}
const tab = (page: Page, name: string) => page.getByRole("navigation").getByRole("button", { name }).click();
const type = async (page: Page, text: string) => {
  await page.getByPlaceholder("Or type here").fill(text);
  await page.keyboard.press("Enter");
};
const say = (text: string) => connections.at(-1)!.socket.send(JSON.stringify({ event: "transcript.final", text, language: "en-IN" }));
const POINTS = { points: [{ clause: 4, quote: "payable every year for 10 years", text: "You pay for 10 years." }, { clause: 4, quote: "not in there", text: "Invented." }] };

test("in the app: read a policy, ask about it, then catch a false claim while listening", async () => {
  const sarvam = fake({
    document_points: [POINTS],
    document_answer: [{ meaning: "", found: true, answer: "30% of the premiums.", sources: [{ clause: 0, quote: "30% of the total premiums paid is payable" }] }],
    claim_check: [
      { claims: [claim(1, "contradicts", "payable every year for 10 years", "You pay for 10 years, not 5.")] },
      { claims: [claim(1, "agrees", "The policy term is 15 years")] },
    ],
  });
  await withApp(sarvam, async (page) => {
    await tab(page, "My document");
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByText("You pay for 10 years.").waitFor();
    assert.equal(await page.getByText("Invented.").count(), 0);
    await type(page, "What if I stop after 2 years?");
    await page.getByText("30% of the premiums.", { exact: true }).waitFor();
    await page.getByText("30% of the total premiums paid is payable").first().waitFor();

    await tab(page, "Listen live");
    const start = page.getByRole("button", { name: "Start listening" });
    assert.ok(await start.isDisabled(), "the other person must be told first");
    await page.getByText("I have told the other person").click();
    await start.click();
    await page.getByRole("heading", { name: "Listening" }).waitFor();
    say("You only pay for five years.");
    const clash = page.locator(".clash");
    await clash.waitFor();
    assert.match(await clash.innerText(), /payable every year for 10 years[\s\S]*not 5/);

    // The connection drops, comes back by itself, and listening carries on.
    connections.at(-1)!.socket.terminate();
    while (connections.length < 2) await page.waitForTimeout(100);
    await page.waitForTimeout(300);
    say("The term is fifteen years.");
    await page.getByText("Matches: 1").waitFor();
    await page.waitForTimeout(500);
    assert.ok(connections.at(-1)!.bytes >= 3_200 && connections.at(-1)!.bytes % 3_200 === 0, "real sound arrived in 100 ms pieces");
    say("Something the model can't be asked about."); // No reply is saved for this one.
    await page.getByText("This couldn't be checked.").waitFor();
    await page.getByRole("button", { name: "Stop listening" }).click();
    await page.getByText("1 thing was different from the document. 1 thing couldn't be checked.").waitFor();
  });
  assert.match(sarvam.prompts.at(-2)!, /context only:\n- You only pay for five years/);
});

test("in the app: a scam call raises the full-screen warning, even if the model can't be reached", async () => {
  const sarvam = fake({ scam_check: [] });
  await withApp(sarvam, async (page) => {
    await tab(page, "Listen live");
    await page.getByText("I have told the other person").click();
    await page.getByRole("button", { name: "Start listening" }).click();
    await page.getByRole("heading", { name: "Listening" }).waitFor();
    say("This is the CBI. There is a money laundering case against you.");
    say("You are under digital arrest. Do not disconnect. Transfer the money now.");
    const alarm = page.getByRole("alertdialog");
    await alarm.waitFor();
    assert.match(await alarm.innerText(), /Hang up now[\s\S]*no “digital arrest”[\s\S]*1930/);
    await page.getByRole("button", { name: "I have hung up" }).click();
    assert.equal(await alarm.count(), 0);
  });
  assert.ok(sarvam.spoken.some((text) => /Hang up now/.test(text)));
});

test("in the app: one sentence opens a rent agreement, which is finished, edited and saved", async () => {
  const sarvam = fake({ route: [{ kind: "rent" }], form_values: [{ values: [
    ...["landlord", "landlordAddress", "tenant", "tenantAddress", "property", "city"].map((key) => ({ key, value: `Test ${key}` })),
    { key: "rent", value: "15000" }, { key: "deposit", value: "45000" },
  ] }] });
  await withApp(sarvam, async (page, launched) => {
    await type(page, "I need a rent agreement, rent is 15 thousand");
    await page.getByText("Please tell me: Start date").waitFor();
    assert.equal(await page.getByLabel("Read and check").count(), 0);
    await page.getByLabel("Start date").fill("2027-01-05");
    await page.getByLabel("Start date").blur();
    const preview = page.getByLabel("Read and check");
    await preview.waitFor();
    assert.match(await preview.inputValue(), /₹15,000 a month[\s\S]*₹45,000/);
    await preview.fill(`${await preview.inputValue()}\n\nMy own extra line.`);
    await page.getByRole("button", { name: "Save as PDF and Word" }).click();
    await page.getByRole("button", { name: "Show in folder" }).click({ timeout: 40_000 });
    const files = (await readdir(join(work, "out"))).filter((name) => name.startsWith("rent"));
    assert.deepEqual(files.map((name) => name.split(".").pop()).sort(), ["docx", "pdf"]);
    const pdf = files.find((name) => name.endsWith("pdf"))!;
    assert.equal((await stat(join(work, "out", pdf))).mode & 0o777, 0o600);
    const saved = await readDocument(await readFile(join(work, "out", pdf)), pdf, { client: sarvam.client, allowUpload: false, signal });
    assert.match(saved.clauses.map(({ text }) => text).join(" "), /15,000[\s\S]*My own extra line/);
    while (!launched.length) await page.waitForTimeout(50);
    assert.equal(launched[0]![0], "nautilus");
  });
});

test("in the app: reporting a fraud puts 1930 first and never submits anything", async () => {
  const sarvam = fake({});
  await withApp(sarvam, async (page, launched) => {
    await tab(page, "Scam help");
    await page.getByRole("button", { name: "I lost money" }).click();
    assert.match(await page.locator(".urgent").innerText(), /^Do this first\s+Call 1930 now/);
    const portal = page.getByRole("link", { name: "Open cybercrime.gov.in" });
    assert.equal(await portal.getAttribute("href"), "https://cybercrime.gov.in/");
    assert.deepEqual(launched, []);
  });
  assert.ok(sarvam.paths.every((path) => path === "/text-to-speech"));
});

test("documents from other websites are refused", async () => {
  const server = await startServer({ apiKey: "test", profile: {}, site: "http://127.0.0.1:9/" });
  try {
    const post = (query: string, origin: string) =>
      fetch(`http://${server.host}/document?${query}`, { method: "POST", body: "x", headers: { origin } }).then(({ status }) => status);
    assert.equal(await post(`token=${server.token}`, "https://evil.test"), 403);
    assert.equal(await post("token=wrong", `http://${server.host}`), 403);
  } finally {
    await server.close();
  }
});
