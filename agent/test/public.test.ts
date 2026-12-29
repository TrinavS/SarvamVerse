import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { WebSocket } from "ws";
import { AgentBrowser } from "../src/browser.ts";
import { startDemoServer } from "../src/demo-server.ts";
import { quotaConfig, QuotaError, SpendMeter, freshUsage } from "../src/limits.ts";
import { startServer } from "../src/server.ts";
import { fake } from "./fake-sarvam.ts";

const options = { apiKey: "test", profile: {}, site: "http://127.0.0.1:9/", public: true, fetchFn: fake({}).fetchFn };

async function cookieFor(url: string) {
  const reply = await fetch(url);
  assert.equal(reply.status, 200);
  const cookie = reply.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  return cookie.split(";")[0]!;
}

const connect = (host: string, cookie: string, origin = `http://${host}`) => new Promise<WebSocket | string>((resolve) => {
  const ws = new WebSocket(`ws://${host}/`, { origin, headers: cookie ? { cookie } : {} });
  ws.on("open", () => resolve(ws));
  ws.on("error", (error) => resolve(error.message));
});

test("a stranger gets in by the clean address, but other websites can't", async () => {
  const server = await startServer(options);
  try {
    assert.match(server.url, /\/app$/);
    const cookie = await cookieFor(server.url);
    assert.match(String(await connect(server.host, "")), /403/);
    assert.match(String(await connect(server.host, cookie, "https://evil.test")), /403/);
    const first = await connect(server.host, cookie);
    assert.ok(first instanceof WebSocket);
    // A second tab takes over, and the first is told why.
    const closed = new Promise<number>((resolve) => first.on("close", resolve));
    const second = await connect(server.host, cookie);
    assert.ok(second instanceof WebSocket);
    assert.equal(await closed, 4001);
    // A malformed address is refused without stopping the server.
    assert.equal((await fetch(`http://${server.host}//`)).status, 400);
    assert.equal((await fetch(`http://${server.host}/healthz`)).status, 200);
    second.close();
  } finally {
    await server.close();
  }
});

test("a hosted app only answers its public host and origin", async () => {
  const server = await startServer({ ...options, publicUrl: "https://sarvamverse.example" });
  const port = Number(server.host.slice(server.host.lastIndexOf(":") + 1));
  const get = (headers: Record<string, string>) => new Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>((resolve, reject) => {
    const request = httpRequest({ host: "127.0.0.1", port, path: "/app", headers }, (response) => {
      response.resume();
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers }));
    });
    request.on("error", reject);
    request.end();
  });
  const connect = (host: string, origin: string, cookie: string) => new Promise<WebSocket | string>((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/`, { origin, headers: { host, cookie } });
    ws.on("open", () => resolve(ws));
    ws.on("error", (error) => resolve(error.message));
  });
  try {
    assert.equal((await get({ host: "evil.example" })).status, 404);
    const good = await get({ host: "sarvamverse.example" });
    assert.equal(good.status, 200);
    const cookie = String(good.headers["set-cookie"]);
    assert.match(cookie, /HttpOnly; SameSite=Strict; Secure/);
    const session = cookie.split(";")[0]!;
    assert.match(String(await connect("sarvamverse.example", "https://evil.example", session)), /403/);
    assert.match(String(await connect("evil.example", "https://sarvamverse.example", session)), /403/);
    const live = await connect("sarvamverse.example", "https://sarvamverse.example", session);
    assert.ok(live instanceof WebSocket);
    live.close();
  } finally {
    await server.close();
  }
});

test("each visitor downloads only their own files, and nothing is opened on the server", async () => {
  const launched: string[] = [];
  const server = await startServer({ ...options, desktop: { open: async () => {}, read: async () => [], press: async () => {}, close: () => {}, launch: async (name) => { launched.push(name); } } });
  const chrome = await chromium.launch();
  try {
    const context = await chrome.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(server.url);
    assert.ok(!page.url().includes("#"), page.url());
    // Save a letter and take it away as a file.
    const files = await page.evaluate(() => new Promise<{ id: string; name: string }[]>((resolve) => {
      const ws = new WebSocket(`ws://${location.host}/`);
      ws.onmessage = (event) => {
        const message = JSON.parse(String(event.data));
        if (message.type === "ready") {
          ws.send(JSON.stringify({ type: "form-start", form: "consumer", language: "en" }));
        }
        // Fill whatever is still missing with something that suits its kind.
        const next = message.type === "form" && message.form?.missing[0];
        if (next) ws.send(JSON.stringify({ type: "form-set", key: next, value: /date|when|start|On$/i.test(next) ? "2026-01-05" : "5000" }));
        if (message.type === "form" && message.form && !message.form.missing.length) ws.send(JSON.stringify({ type: "form-save", text: message.form.text }));
        if (message.type === "saved") resolve(message.files);
      };
    }));
    const pdf = files.find(({ name }) => name.endsWith(".pdf"))!;
    const mine = await context.request.get(`http://${server.host}/file/${pdf.id}`);
    assert.equal(mine.status(), 200);
    assert.match(mine.headers()["content-disposition"]!, /^attachment/);
    assert.equal((await mine.body()).subarray(0, 4).toString(), "%PDF");
    const stranger = await cookieFor(server.url);
    assert.equal((await fetch(`http://${server.host}/file/${pdf.id}`, { headers: { cookie: stranger } })).status, 404);
    assert.equal((await fetch(`http://${server.host}/file/${pdf.id}`)).status, 404);
    assert.deepEqual(launched, []);
  } finally {
    await chrome.close();
    await server.close();
  }
});

test("a website chosen by a stranger can't reach this computer", async () => {
  const local = await startDemoServer();
  try {
    await assert.rejects(AgentBrowser.open(local.url, { headless: true, publicOnly: true }));
  } finally {
    await local.close();
  }
});

test("spending stops at the visitor's, the network's and the day's limit", () => {
  const meter = new SpendMeter({ ...quotaConfig({}), sessionCalls: 2, ipDailyCalls: 3, globalDailyCalls: 4 });
  const one = freshUsage();
  meter.before(one, "a");
  meter.before(one, "a");
  assert.throws(() => meter.before(one, "a"), QuotaError);
  meter.before(freshUsage(), "a");
  assert.throws(() => meter.before(freshUsage(), "a"), /network/);
  meter.before(freshUsage(), "b");
  assert.throws(() => meter.before(freshUsage(), "c"), /daily/);
});

test("uploads stop at the visitor's, the network's and the day's limit", () => {
  const meter = new SpendMeter({ ...quotaConfig({}), uploadsPerSession: 2, ipDailyUploads: 3, globalDailyUploads: 4 });
  const one = freshUsage();
  meter.upload(one, "a");
  meter.upload(one, "a");
  assert.throws(() => meter.upload(one, "a"), /session has reached/);
  meter.upload(freshUsage(), "a");
  assert.throws(() => meter.upload(freshUsage(), "a"), /network/);
  meter.upload(freshUsage(), "b");
  assert.throws(() => meter.upload(freshUsage(), "c"), /shared demo/);
});
