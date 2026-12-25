import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import type { Approval } from "../src/agent.ts";
import { AgentBrowser } from "../src/browser.ts";
import { startDemoServer } from "../src/demo-server.ts";
import type { Desktop } from "../src/desktop.ts";
import { SarvamClient } from "../src/sarvam.ts";
import { startServer } from "../src/server.ts";
import { parseScenes } from "../src/storyboard.ts";
import { duration, makeVideo, type VideoOptions } from "../src/video.ts";

const SITE = `<title>Crowd Twin</title><style>body{margin:0;background:#fff}#game{background:#00f;color:#fff;height:500px}</style>
<nav><button onclick="show('home')">Home</button><button onclick="show('game')">Game</button>
<form><button>Buy now</button></form></nav>
<main><section id=home><h1>Plan safer winter crowds</h1></section><section id=game hidden><h1>Guide the crowd</h1></section></main>
<script>function show(id){for(const s of document.querySelectorAll('section'))s.hidden=s.id!==id}</script>`;
const TONE_SECONDS = 1.2;
const work = mkdtempSync(join(tmpdir(), "video-test-"));
let tone: Buffer;
let site: Awaited<ReturnType<typeof startDemoServer>>;
before(async () => {
  const file = join(work, "tone.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=440", "-t", String(TONE_SECONDS), file]);
  tone = readFileSync(file);
  site = await startDemoServer({ "/twin": SITE });
});
after(async () => {
  await site.close();
  rmSync(work, { recursive: true });
});

const SENTENCE = "This page helps you plan safer winter crowds, one step at a time, with a simple map.";
const BRIEF = { open: [2, 3], seconds: 20, language: "en-IN" };
const SCENES = { scenes: [
  { screen: 0, say: `This is Crowd Twin. ${SENTENCE}`, point: "Plan safer winter crowds" },
  { screen: 1, say: `Open the game to guide the crowd. ${SENTENCE}`, point: "Guide the crowd" },
  { screen: 1, say: `That is all. ${SENTENCE}`, point: "words that are not there" },
] };

/** Answers model calls in order and speaks a tone, so nothing here uses Sarvam. */
function fake(replies: object[]) {
  const prompts: string[] = [];
  const spoken: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    if (url.endsWith("/text-to-speech")) {
      spoken.push(body.text);
      return Response.json({ audios: [tone.toString("base64")] });
    }
    prompts.push(body.messages.at(-1).content);
    const reply = replies.shift();
    assert.ok(reply, "more model calls than expected");
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }] });
  }) as typeof fetch;
  return { fetchFn, prompts, spoken };
}

async function make(over: Partial<VideoOptions> = {}, replies: object[] = [BRIEF, SCENES]) {
  const folder = mkdtempSync(join(work, "out-"));
  const sarvam = fake(replies);
  const approvals: Approval[] = [];
  const browser = await AgentBrowser.open(`${site.url}/twin`, { headless: true });
  try {
    const file = await makeVideo({
      client: new SarvamClient("test", () => {}, sarvam.fetchFn), browser, instruction: "Explain the game", language: "en-IN",
      profile: {}, signal: new AbortController().signal, folder, onStage: () => {},
      approve: async (request) => { approvals.push(request); return true; },
      review: async (lines) => lines.map(({ say }) => say), ...over,
    });
    return { file, approvals, folder, ...sarvam };
  } finally {
    await browser.close();
  }
}

const leftovers = () => readdirSync(tmpdir()).filter((name) => name.startsWith("sarvamverse-video-"));
/** The average colour of a small area at one moment. */
const colour = (file: string, second: number, x: number, y: number) => [...execFileSync("ffmpeg", [
  "-v", "error", "-ss", String(second), "-i", file, "-frames:v", "1", "-vf", `crop=40:40:${x}:${y},scale=1:1`,
  "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
])];

test("makes a video with sound that shows the right screen in each scene", async () => {
  const { file, approvals, prompts, spoken } = await make();
  assert.ok(file);
  const streams = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file], { encoding: "utf8" });
  assert.match(streams, /video/);
  assert.match(streams, /audio/);
  const seconds = await duration(file);
  const voice = 3 * (TONE_SECONDS + 0.45);
  assert.ok(seconds > voice - 0.5 && seconds < voice + 2.5, `${seconds} seconds`);
  const start = colour(file, 0.8, 900, 300);
  const end = colour(file, seconds - 0.8, 900, 300);
  assert.ok(start[0]! > 200, `first screen is white, got ${start}`);
  assert.ok(end[0]! < 90 && end[2]! > 180, `game screen is blue, got ${end}`);
  assert.deepEqual(approvals.map(({ target }) => target), ["Game"], "the buy button is never offered");
  assert.match(prompts[1]!, /Screen 1: Game[\s\S]*Guide the crowd/);
  assert.equal(spoken.length, 3);
  assert.deepEqual(leftovers(), []);
});

test("saying no to the buttons or the script makes nothing", async () => {
  const buttons = await make({ approve: async () => false }, [BRIEF]);
  const script = await make({ review: async () => null });
  for (const { file, folder, spoken } of [buttons, script]) {
    assert.equal(file, null);
    assert.equal(spoken.length, 0);
    assert.deepEqual(readdirSync(folder), []);
  }
});

test("stopping while recording leaves no files", async () => {
  const stop = new AbortController();
  const folder = mkdtempSync(join(work, "stop-"));
  await assert.rejects(make({
    signal: stop.signal, folder,
    onStage: (stage) => { if (stage === "record") setTimeout(() => stop.abort(), 1_500); },
  }));
  assert.deepEqual(readdirSync(folder), []);
  assert.deepEqual(leftovers(), []);
});

test("a script that is too long is shortened before the user sees it", async () => {
  const long = { scenes: SCENES.scenes.map((scene) => ({ ...scene, say: "word ".repeat(80) })) };
  const { spoken } = await make({}, [BRIEF, long, SCENES]);
  assert.equal(spoken[0], SCENES.scenes[0]!.say);
});

test("a script that is too short is written again, but only once", async () => {
  const short = { scenes: SCENES.scenes.map((scene) => ({ ...scene, say: "Short." })) };
  const { prompts, spoken } = await make({}, [BRIEF, short, short]);
  assert.match(prompts[2]!, /too short/);
  assert.equal(spoken[0], "Short.");
});

test("scenes for screens that were never opened are rejected", () => {
  assert.throws(() => parseScenes(JSON.stringify(SCENES), 1), /not opened/);
  assert.throws(() => parseScenes('{"scenes":[]}', 1), /no usable scenes/);
});

test("in the app: edit the script, watch the video, and get an honest no for other requests", async () => {
  const launched: string[][] = [];
  const desktop: Desktop = {
    open: async () => {}, read: async () => [], press: async () => {}, close: () => {},
    launch: async (command, args) => { launched.push([command, ...args]); },
  };
  const sarvam = fake([
    { kind: "video", reason: "" }, { actions: [{ type: "video" }] }, { ...BRIEF, open: [] }, { scenes: SCENES.scenes.map((scene) => ({ ...scene, screen: 0 })) },
    { kind: "cannot", reason: "I can't make songs." },
  ]);
  const folder = mkdtempSync(join(work, "ui-"));
  const server = await startServer({
    apiKey: "test", profile: {}, site: `${site.url}/twin`, headless: true, fetchFn: sarvam.fetchFn, desktop, videoFolder: folder,
  });
  const chrome = await chromium.launch();
  try {
    const page = await chrome.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(server.url);
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("navigation").getByRole("button", { name: "Other tasks" }).click();
    await page.getByRole("button", { name: "Make a video" }).click();
    await page.keyboard.press("Enter");
    await page.getByRole("textbox", { name: "Crowd Twin" }).first().fill("My own words.");
    await page.getByRole("button", { name: "Yes, go ahead" }).click();
    await page.getByRole("heading", { name: "Done" }).waitFor();
    assert.ok(sarvam.spoken.includes("My own words."));
    const length = await page.locator("video").evaluate((video: HTMLVideoElement) => new Promise<number>((resolve, reject) => {
      if (video.readyState) resolve(video.duration);
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error("the video did not load"));
    }));
    assert.ok(length > 3);
    assert.equal((await fetch(`http://${server.host}/video?token=wrong`)).status, 404);
    await page.getByRole("button", { name: "Show in folder" }).click();

    await page.getByLabel("Or type here").fill("Make a song");
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "I can't do this" }).waitFor();
    assert.ok(await page.getByText("I can't make songs.").isVisible());
    assert.equal(launched.length, 1, "no note was opened");
    assert.equal(launched[0]![0], "nautilus");
  } finally {
    await chrome.close();
    await server.close();
  }
});
