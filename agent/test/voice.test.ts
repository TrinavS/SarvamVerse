import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { WebSocket } from "ws";
import { loadProfile } from "../src/config.ts";
import type { Desktop } from "../src/desktop.ts";
import { startDemoServer } from "../src/demo-server.ts";
import type { Receipt } from "../src/receipt.ts";
import { parseMessage, startServer } from "../src/server.ts";

const key = (name: string) => `{{mother.${name}}}`;
// The shape sarvam-105b really returns for the demo form.
const PLANS = [
  [["fill", 1, key("name")], ["fill", 2, key("dob")], ["select", 3, key("gender")], ["fill", 4, key("mobile")], ["fill", 5, key("address")]],
  [["select", 6, key("district")], ["fill", 7, key("pincode")], ["click", 8]],
  [["done", undefined, `${key("name")} का काम हो गया`]],
].map((actions) => JSON.stringify({ actions: actions.map(([type, id, value]) => ({ type, id, value })) }));

/** Answers like Sarvam from saved replies, so these tests cost nothing. */
function fakeSarvam(transcripts: string[], options: { slowSpeech?: boolean; plans?: string[] } = {}) {
  const spoken: string[] = [];
  const clips: number[] = [];
  const languages: unknown[] = [];
  const plans = [...(options.plans ?? PLANS)];
  const prompts: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    if (url.endsWith("/speech-to-text")) {
      clips.push(((init.body as FormData).get("file") as File).size);
      languages.push((init.body as FormData).get("language_code"));
      return Response.json({ transcript: transcripts.shift(), language_code: "hi-IN" });
    }
    if (url.endsWith("/text-to-speech")) {
      spoken.push(JSON.parse(init.body as string).text);
      if (options.slowSpeech) {
        await new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)));
      }
      return Response.json({ audios: ["AAAA"] });
    }
    if ((init.body as string).includes('"request_check"')) {
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"kind":"task","reason":""}' } }] });
    }
    prompts.push(JSON.parse(init.body as string).messages[1].content);
    const content = plans.shift();
    assert.ok(content, "more model calls than expected");
    return Response.json({
      choices: [{ finish_reason: "stop", message: { content } }], usage: { prompt_tokens: 600, completion_tokens: 100 },
    });
  }) as typeof fetch;
  return { fetchFn, spoken, clips, languages, prompts };
}

const receipts: Receipt[] = [];
let demo: Awaited<ReturnType<typeof startDemoServer>>;
let chrome: Browser;
before(async () => {
  demo = await startDemoServer();
  chrome = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
});
after(async () => {
  await chrome.close();
  await demo.close();
});

async function withUi(
  sarvam: ReturnType<typeof fakeSarvam>, run: (page: Page) => Promise<void>,
  extra: { desktop?: Desktop; notesFolder?: string } = {},
) {
  const server = await startServer({
    apiKey: "test", profile: loadProfile(), site: demo.url, headless: true, fetchFn: sarvam.fetchFn, ...extra,
    saveReceipt: async (receipt) => { receipts.push(receipt); return "/tmp/receipt.txt"; },
  });
  const page = await chrome.newPage();
  page.setDefaultTimeout(8_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url);
    await page.getByRole("navigation").locator(".nav-more > button, [aria-haspopup]").first().click();
    await page.getByRole("menuitem", { name: "और काम" }).click();
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await server.close();
  }
}

/** Taps to start and taps again to stop. */
async function tapToTalk(page: Page) {
  await page.locator(".mic").click();
  await page.locator(".mic.recording").waitFor();
  await page.waitForTimeout(700); // Real recording time, not a wait for the app.
  await page.locator(".mic").click();
}

/** Holds the button down while talking. */
async function talk(page: Page) {
  const box = (await page.locator(".mic").boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.locator(".mic.recording").waitFor();
  await page.waitForTimeout(700); // Real recording time, not a wait for the app.
  await page.mouse.up();
}

test("voice to submitted form: unclear speech is not approval, 'haan' is", async () => {
  const sarvam = fakeSarvam(["मेरी माँ के लिए यह फ़ॉर्म भर दो", "हाँ लेकिन तारीख बदलो", "हाँ"]);
  await withUi(sarvam, async (page) => {
    await page.locator(".advanced-settings > summary").click();
    await page.getByText("जानकारी बोलकर सुनाएँ").click();
    await tapToTalk(page);
    const card = page.getByRole("alertdialog");
    await card.waitFor();
    assert.match(await card.innerText(), /1961-08-14[\s\S]*560038/);
    await talk(page);
    await page.getByText("समझ नहीं आया").waitFor();
    assert.ok(await card.isVisible());
    await talk(page);
    await page.getByText("Sunita Verma का काम हो गया").waitFor();
    assert.match(await page.locator("ol").innerText(), /“Full name” भरा/);
    assert.doesNotMatch(await page.locator("ol").innerText(), /\{\{/);
    assert.ok(await page.locator(".view").evaluate((img: HTMLImageElement) => img.naturalWidth > 0));
    await page.getByRole("button", { name: "रसीद टेक्स्ट एडिटर में खोलें" }).click();
    await page.getByRole("link", { name: /receipt\.txt/ }).waitFor();
    assert.equal(receipts[0]!.values.length, 7);
    assert.match(await page.locator(".stats").innerText(), /4 model calls · 2100 tokens/);
  });
  assert.ok(sarvam.clips.length === 3 && sarvam.clips.every((size) => size > 500), "real audio was sent");
  assert.deepEqual(sarvam.languages, ["unknown", "hi-IN", "hi-IN"]);
  assert.ok(sarvam.spoken.some((text) => text.includes("Sunita Verma") && text.includes("5 6 0 0 3 8")));
});

test("with read-back off, no saved value is sent to speech", async () => {
  const sarvam = fakeSarvam([]);
  await withUi(sarvam, async (page) => {
    await page.getByPlaceholder("या यहाँ लिखिए").fill("फ़ॉर्म भर दो");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "हाँ, आगे बढ़ें" }).click();
    await page.getByText("Sunita Verma का काम हो गया").waitFor();
  });
  assert.ok(sarvam.spoken.length >= 2);
  for (const value of Object.values(loadProfile().mother!)) {
    assert.ok(!sarvam.spoken.join().includes(value), `${value} was not spoken`);
  }
});

test("one sentence reads a website, then writes a note in a desktop app", async () => {
  const folder = await mkdtemp(join(tmpdir(), "notes-"));
  const launched: string[][] = [];
  const desktop: Desktop = {
    open: async () => {}, read: async () => [], press: async () => {}, close: () => {},
    launch: async (command, args) => { launched.push([command, ...args]); },
  };
  const plan = (...actions: object[]) => JSON.stringify({ actions });
  const sarvam = fakeSarvam([], { plans: [
    plan({ type: "open", value: "Notes" }), // Without facts, so they are asked for.
    plan({ type: "open", value: "Notes", note: "शाहजहाँ ने बनवाया" }),
    plan({ type: "fill", id: 1, value: "ताजमहल शाहजहाँ ने बनवाया।" }),
    plan({ type: "done", value: "नोट लिख दिया" }),
  ] });
  try {
    await withUi(sarvam, async (page) => {
      await page.getByPlaceholder("या यहाँ लिखिए").fill("ताजमहल किसने बनवाया? नोट में लिख दो");
      await page.keyboard.press("Enter");
      await page.getByText("नोट लिख दिया").waitFor();
      assert.equal(await page.locator(".view").count(), 0);
    }, { desktop, notesFolder: folder });
    const [file] = await readdir(folder);
    assert.equal(await readFile(join(folder, file!), "utf8"), "ताजमहल शाहजहाँ ने बनवाया।\n");
    assert.deepEqual(launched, [["gnome-text-editor", "--new-window", join(folder, file!)]]);
    assert.match(sarvam.prompts[1]!, /using only facts from the page/);
    assert.match(sarvam.prompts[2]!, /Facts noted before: शाहजहाँ ने बनवाया[\s\S]*Whole note text/);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("a file path in the website box gets a clear message", async () => {
  await withUi(fakeSarvam([]), async (page) => {
    await page.locator(".advanced-settings > summary").click();
    await page.getByLabel("वेबसाइट").fill("file:///home/me/index.html");
    await page.getByPlaceholder("या यहाँ लिखिए").fill("फ़ॉर्म भर दो");
    await page.keyboard.press("Enter");
    await page.getByText("यह वेब पता नहीं है").waitFor();
  });
});

test("stop works while the agent is speaking and waiting for approval", async () => {
  await withUi(fakeSarvam([], { slowSpeech: true }), async (page) => {
    await page.getByPlaceholder("या यहाँ लिखिए").fill("फ़ॉर्म भर दो");
    await page.keyboard.press("Enter");
    await page.getByRole("alertdialog").waitFor();
    await page.getByRole("button", { name: "रोकिए" }).click();
    await page.getByRole("heading", { name: "रोक दिया गया" }).waitFor();
    assert.equal(await page.getByRole("alertdialog").count(), 0);
  });
});

test("other websites and wrong tokens can't connect", async () => {
  const server = await startServer({ apiKey: "test", profile: {}, site: demo.url });
  const connect = (token: string, origin: string) => new Promise<string>((resolve) => {
    const ws = new WebSocket(`ws://${server.host}/?token=${token}`, { origin });
    ws.on("open", () => { ws.close(); resolve("open"); });
    ws.on("error", (error) => resolve(error.message));
  });
  try {
    const own = `http://${server.host}`;
    assert.match(await connect(server.token, "https://evil.test"), /403/);
    assert.match(await connect("wrong", own), /403/);
    assert.equal(await connect(server.token, own), "open");
  } finally {
    await server.close();
  }
});

test("malformed messages are rejected", () => {
  for (const bad of ["x", "null", "[]", '{"type":"approve","id":"1","yes":true}', '{"type":"text","text":"a"}', '{"type":"run"}']) {
    assert.equal(parseMessage(bad), null, bad);
  }
  assert.deepEqual(parseMessage('{"type":"cancel"}'), { type: "cancel" });
});
