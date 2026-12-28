import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { WebSocketServer } from "ws";
import type { Approval } from "../src/agent.ts";
import { AgentBrowser, EMPTY, type PageElement } from "../src/browser.ts";
import type { Desktop } from "../src/desktop.ts";
import { place, proveDiagram } from "../src/diagram.ts";
import { cleanupFor, findBox, offeredSteps, planSteps, usableSteps } from "../src/explore.ts";
import { SarvamClient } from "../src/sarvam.ts";
import { startServer } from "../src/server.ts";
import { checkScript, estimateSeconds, type Brief, type Script } from "../src/storyboard.ts";
import { describeFlows, Traffic, type Flow } from "../src/traffic.ts";
import { duration, fit, makeVideo, type Review, type VideoOptions } from "../src/video.ts";

/** A small live website: Start makes the server stream positions, and Reset stops it. */
const SITE = `<title>Crowd Twin</title><style>body{margin:0;background:#fff;font:20px sans-serif}#map{background:#00f;color:#fff;height:500px}</style>
<nav><button id=start>Start crowd</button><button onclick="document.getElementById('map').hidden=false">Map</button><button id=reset>Reset</button><button>Dead button</button><button onclick="pop.showModal()">Pop-up</button><dialog id=pop><p>A pop-up in the way</p><button onclick="pop.close()">Close</button></dialog>
<form><button>Buy now</button></form></nav>
<main><h1>Plan safer winter crowds</h1><p id=state>Waiting</p><section id=map hidden><h2>Guide the crowd</h2></section></main>
<script>const ws=new WebSocket('ws://'+location.host+'/engine');const go=(type)=>ws.send(JSON.stringify({type,visitor:'Sunita Verma'}));
ws.onopen=()=>go('state.get');start.onclick=()=>go('simulation.start');reset.onclick=()=>go('simulation.reset');
ws.onmessage=(e)=>{const m=JSON.parse(e.data);state.textContent=m.type==='simulation.tick'?'Running '+m.tick:'Idle'}</script>`;
const TONE_SECONDS = 1.2;
const work = mkdtempSync(join(tmpdir(), "video-test-"));
const commands: string[] = [];
let tone: Buffer;
let site: { url: string; close(): void };
before(async () => {
  const file = join(work, "tone.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=440", "-t", String(TONE_SECONDS), file]);
  tone = readFileSync(file);
  const http = createServer((_, response) => { response.writeHead(200, { "Content-Type": "text/html" }).end(SITE); });
  const sockets = new WebSocketServer({ server: http });
  sockets.on("connection", (ws) => {
    let timer: NodeJS.Timeout | undefined;
    let tick = 0;
    ws.on("message", (raw) => {
      const { type } = JSON.parse(String(raw));
      commands.push(type);
      clearInterval(timer);
      if (type === "simulation.start") timer = setInterval(() => ws.send(JSON.stringify({ type: "simulation.tick", tick: ++tick, agents: [{ x: 1 }], user9000000001: 1 })), 60);
      else ws.send(JSON.stringify({ type: "state.snapshot", state: { visitors: ["Sunita Verma"], paths: [] } }));
    });
    ws.on("close", () => clearInterval(timer));
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  site = { url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/`, close: () => { for (const ws of sockets.clients) ws.terminate(); http.close(); http.closeAllConnections(); } };
});
after(() => {
  site.close();
  rmSync(work, { recursive: true });
});

const BRIEF = {
  items: [{ text: "Explain the website", data_flow: false }, { text: "How data flows", data_flow: true }],
  avoid: ["prices"], seconds: 24, language: "en-IN", steps: ["Pop-up", "Dead button", "Buy now"].map((button) => ({ button, shows: "" })),
};
const DIAGRAM = {
  nodes: [
    { id: "server", name: "Crowd server", detail: "moves the visitors", proof: "F1" },
    { id: "db", name: "Database", detail: "stores everything", proof: "it is surely there" },
  ],
  arrows: [
    { from: "page", to: "server", label: "Start command", proof: "F2" }, { from: "server", to: "page", label: "Visitor positions", proof: "F1" },
    { from: "server", to: "db", label: "Saved data", proof: "F1" },
  ],
  conflict: "",
};
const SCRIPT = {
  scenes: [
    { item: 1, show: "S1", arrow: 0, say: "Crowd Twin helps you plan much safer winter crowds.", point: "Plan safer winter crowds" },
    { item: 1, show: "S2", arrow: 0, say: "Press start and the visitors begin to move.", point: "" },
    { item: 1, show: "S3", arrow: 0, say: "The map helps you to guide the whole crowd.", point: "Guide the crowd" },
    { item: 2, show: "D", arrow: 1, say: "Your click goes to the server as a command.", point: "" },
    { item: 2, show: "D", arrow: 2, say: "The server sends back new positions all the time.", point: "" },
    { item: 1, show: "S5", arrow: 0, say: "So you see trouble before it can really happen.", point: "" },
  ],
  missing: [],
};

/** Answers each kind of model call from its own list and speaks a tone, so nothing here uses Sarvam. */
function fake(replies: Record<string, object[]>) {
  const prompts: Record<string, string[]> = {};
  const spoken: string[] = [];
  const left = structuredClone(replies);
  const fetchFn = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    if (url.endsWith("/text-to-speech")) {
      spoken.push(body.text);
      return Response.json({ audios: [tone.toString("base64")] });
    }
    const name = body.response_format.json_schema.name as string;
    (prompts[name] ??= []).push(body.messages.at(-1).content);
    const reply = left[name]?.shift();
    assert.ok(reply, `no reply saved for ${name}`);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }] });
  }) as typeof fetch;
  return { fetchFn, prompts, spoken };
}
const REPLIES = { video_brief: [BRIEF], video_diagram: [DIAGRAM, DIAGRAM], video_script: [SCRIPT] };
const agree = async ({ lines, labels }: Review) => ({ sentences: lines.map(({ say }) => say), labels: labels.map(({ text }) => text) });

async function make(over: Partial<VideoOptions> = {}, replies: Record<string, object[]> = REPLIES) {
  const folder = mkdtempSync(join(work, "out-"));
  const sarvam = fake(replies);
  const approvals: Approval[] = [];
  const reviews: Review[] = [];
  const browser = await AgentBrowser.open(site.url, { headless: true });
  commands.length = 0;
  try {
    const file = await makeVideo({
      client: new SarvamClient("test", () => {}, sarvam.fetchFn), browser, instruction: "Explain it and how data flows", language: "en-IN",
      profile: {}, signal: new AbortController().signal, folder, watchMs: 500, onStage: () => {},
      approve: async (request) => { approvals.push(request); return true; },
      review: async (review) => { reviews.push(review); return agree(review); }, ...over,
    });
    return { file, approvals, reviews, folder, ...sarvam };
  } finally {
    await browser.close();
  }
}

/** The average colour of a small area at one moment. */
const colour = (file: string, second: number, x: number, y: number) => [...execFileSync("ffmpeg", [
  "-v", "error", "-ss", String(second), "-i", file, "-frames:v", "1", "-vf", `crop=20:20:${x}:${y},scale=1:1`,
  "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
])];

test("uses the website, draws only proven data flow, and films it all", { timeout: 90_000 }, async () => {
  const { file, approvals, reviews, prompts, spoken } = await make();
  assert.ok(file);
  assert.equal(approvals.length, 1, "asked once");
  assert.equal(approvals[0]!.target, "Start crowd → Map → Pop-up → Dead button → Reset", "the buy button is never offered");
  assert.deepEqual(commands.filter((type) => type.startsWith("simulation")), ["simulation.start", "simulation.reset"], "started once and put back");

  const material = prompts.video_script![0]!;
  assert.match(material, /after pressing "Map"/);
  assert.match(material, /S5: after pressing "Dead button"/, "the pop-up in the way was closed");
  assert.match(material, /simulation\.start \(first after: pressing "Start crowd"\)/);
  assert.match(material, /Fields: .*visitors/);
  assert.doesNotMatch(JSON.stringify(prompts), /Sunita|9000000001/, "values are never sent");
  assert.match(prompts.video_diagram![1]!, /Box "Database" has no proof/);

  const review = reviews[0]!;
  assert.deepEqual(review.labels.map(({ text }) => text), ["Website", "Crowd server", "Start command", "Visitor positions"]);
  assert.deepEqual(review.items.map(({ missing }) => missing), [null, null]);
  assert.deepEqual(review.avoid, ["prices"]);

  assert.equal(spoken.length, 6);
  const seconds = await duration(file);
  const each = seconds / 6;
  const size = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
  assert.equal(size.trim(), "1920,1080");
  const mapScene = colour(file, each * 3 - 0.3, 960, 600);
  assert.ok(mapScene[2]! > 180 && mapScene[0]! < 90, `the map is blue, got ${mapScene}`);
  const drawn = colour(file, each * 4 + each / 2, 200, 60);
  assert.ok(drawn[0]! < 60 && drawn[2]! < 90, `the diagram is dark, got ${drawn}`);
  const strip = colour(file, each / 2, 30, 1000);
  assert.ok(strip.every((value) => value < 60), "captions sit below the website");
  assert.deepEqual(readdirSync(tmpdir()).filter((name) => name.startsWith("sarvamverse-video-")), []);
});

test("saying no makes nothing", { timeout: 90_000 }, async () => {
  const buttons = await make({ approve: async () => false });
  assert.deepEqual(commands.filter((type) => type.startsWith("simulation")), []);
  const script = await make({ review: async () => null });
  for (const { file, folder, spoken } of [buttons, script]) {
    assert.equal(file, null);
    assert.equal(spoken.length, 0);
    assert.deepEqual(readdirSync(folder), []);
  }
});

test("stopping while the website runs puts it back", { timeout: 90_000 }, async () => {
  commands.length = 0;
  const stop = new AbortController();
  const watch = setInterval(() => { if (commands.includes("simulation.start")) stop.abort(); }, 50);
  await assert.rejects(make({ signal: stop.signal }));
  clearInterval(watch);
  assert.deepEqual(commands.filter((type) => type.startsWith("simulation")), ["simulation.start", "simulation.reset"]);
});

const brief: Brief = { items: [{ text: "Explain it", dataFlow: false }, { text: "Data flow", dataFlow: true }], avoid: [], seconds: 21, language: "en-IN", steps: [] };
const line = (item: number, shot: number | null, say = "This sentence is long enough to last for about five seconds here.", arrow = 0) => ({ item, shot, arrow, say, point: "" });

test("the script has to do what was asked, at the length asked for", () => {
  const check = (scenes: Script["scenes"], missing: Script["missing"] = []) => checkScript({ scenes, missing }, brief, 2, 1, "30 GW").join("\n");
  const good = [line(1, 0), line(1, 1), line(2, null), line(1, 1)];
  assert.ok(Math.abs(estimateSeconds(good, "en-IN") - 21) < 1.5);
  assert.equal(check(good), "");
  assert.match(check([line(1, 0), line(1, 1), line(1, 1), line(1, 1)]), /Item 2 is not covered[\s\S]*Arrow 1/);
  assert.match(check([...good.slice(0, 3), line(7, 1)]), /not for any request item/);
  assert.match(check([...good.slice(0, 3), line(1, 5)]), /does not exist/);
  assert.match(check([line(1, 0), line(1, 0), line(1, 0), line(1, 0), line(2, null), line(1, 0)]), /same screen/);
  assert.match(check([...good, ...good, ...good]), /user asked for 21\. Shorten/);
  assert.match(check([line(2, null), line(1, 1), line(1, 1), line(1, 0)]), /Start with a screen/);
  assert.match(check([...good.slice(0, 3), line(1, 1, "It handles 45 visitors in the square at the very same time, always.")]), /says 45/);
});

test("pauses and speed bring the voice to the length asked for", () => {
  for (const clips of [[5, 5, 5, 5], [6, 6, 5, 5], [4.6, 4.6, 4.6, 4.6]]) {
    const { pause, tempo } = fit(clips, 22);
    const total = clips.reduce((sum, clip) => sum + clip / tempo + pause, 0);
    assert.ok(Math.abs(total / 22 - 1) < 0.1, `${total}`);
    assert.ok(tempo >= 0.9 && tempo <= 1.15);
  }
});

const flow = (id: string, way: Flow["way"]): Flow => ({ id, place: "example.com/engine", way, live: true, count: 5, names: [{ name: "state.snapshot", after: "" }], fields: ["visitors"] });

test("a diagram shows only what was seen, written on the website or in the notes", () => {
  const flows = [flow("F1", "receives"), flow("F2", "sends")];
  const node = (id: string, name: string, proof: string) => ({ id, name, detail: "", proof });
  const arrow = (from: string, to: string, label: string, proof: string) => ({ from, to, label, proof });
  const prove = (nodes: object[], arrows: object[], sources = "The C++ Crowd Engine moves people") => proveDiagram({ nodes, arrows }, flows, sources);
  const { diagram, problems } = prove(
    [node("engine", "Crowd Engine", "C++ Crowd Engine"), node("db", "Postgres", "Crowd Engine moves"), node("q", "Queue", "made up words")],
    [arrow("page", "engine", "Start", "F2"), arrow("engine", "page", "Positions", "F1: message types state.snapshot"), arrow("page", "engine", "Backwards", "F1"), arrow("engine", "db", "Saves", "F1")],
  );
  assert.deepEqual(diagram!.nodes.map(({ id }) => id), ["page", "engine"]);
  assert.deepEqual(diagram!.arrows.map(({ label }) => label), ["Start", "Positions"]);
  assert.equal(diagram!.arrows[0]!.seen, "state.snapshot");
  assert.equal(problems.length, 3, "two boxes without proof, and one arrow going the wrong way");
  assert.match(prove([node("engine", "Engine", "Crowd Engine")], [arrow("engine", "page", "Commands", "F2")]).problems.join(), /must go from "page"/);
  assert.equal(prove([], []).diagram, null);
  const chain = ["page", "a", "b", "c", "d", "e"];
  const spots = [...place({ nodes: chain.map((id) => ({ id, name: id, detail: "" })), arrows: chain.slice(1).map((to, i) => ({ from: chain[i]!, to, label: "", seen: "" })) }).values()];
  assert.equal(new Set(spots.map(({ x, y }) => `${x} ${y}`)).size, 6, "boxes never overlap");
});

test("only names are kept from what a website sends", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => (route.request().url().includes("/api/")
      ? route.fulfill({ json: { type: "Sunita Verma lives here", orders: [{ pin: 1 }], "9000000001": true } })
      : route.fulfill({ contentType: "text/html", body: "<p>Hi" })));
    const traffic = new Traffic(page);
    await page.goto("http://shop.test/");
    await page.evaluate(() => fetch("/api/users/84213?email=a@b.c", { method: "POST", body: JSON.stringify({ email: "a@b.c" }) }).then((reply) => reply.text()));
    await page.waitForTimeout(200);
    const text = describeFlows(traffic.flows());
    assert.match(text, /sends data to shop\.test\/api\/users\/…[\s\S]*Fields: email[\s\S]*receives data[\s\S]*Fields: orders/);
    assert.doesNotMatch(text, /Sunita|9000000001|a@b|84213/);
  } finally {
    await browser.close();
  }
});

test("only harmless buttons are used, and starting something brings its reset button", () => {
  const button = (name: string, over: Partial<PageElement> = {}): PageElement => ({ ...EMPTY, role: "button", name, ...over });
  const all = [button("Start simulation"), button("Delete layout"), button("Pay"), button("Send", { submits: true }), button("Reset"), button("Off", { disabled: true }), { ...EMPTY, name: "Search" }];
  assert.deepEqual(usableSteps(all, new Set(["a.b"])).map(({ name }) => name), ["Start simulation", "Reset"]);
  assert.deepEqual(offeredSteps(all, new Set(["a.b"])).map(({ name }) => name), ["Start simulation"]);
  const more = [...all, button("Top view"), { ...EMPTY, role: "checkbox", name: "Heat" }, button("Edit layout"), button("Game")];
  assert.deepEqual(planSteps([button("Game")], offeredSteps(more, new Set(["a.b"])), true).map(({ name }) => name), ["Start simulation", "Top view", "Heat", "Game"]);
  assert.deepEqual(planSteps([], offeredSteps(all, new Set(["a.b"])), false), [], "nothing is started unless it is needed");
  assert.equal(cleanupFor([all[0]!], all)?.name, "Reset");
  assert.equal(cleanupFor([button("Map")], all), null);
  const box = (text: string, width: number) => ({ text, x: 0, y: 0, width, height: 10 });
  assert.equal(findBox([box("The Crowd map and more", 500), box("Crowd map", 80)], "crowd  MAP")?.width, 80);
  assert.equal(findBox([box("Crowd map", 80)], ""), null);
});

test("in the app: add notes, edit the script and diagram, watch the video, and get an honest no", { timeout: 90_000 }, async () => {
  const launched: string[][] = [];
  const desktop: Desktop = {
    open: async () => {}, read: async () => [], press: async () => {}, close: () => {},
    launch: async (command, args) => { launched.push([command, ...args]); },
  };
  const sarvam = fake({
    ...REPLIES, video_brief: [{ ...BRIEF, steps: [{ button: "start CROWD", shows: "" }] }], video_diagram: [{ ...DIAGRAM, nodes: DIAGRAM.nodes.slice(0, 1), arrows: DIAGRAM.arrows.slice(0, 2) }],
    video_script: [{ ...SCRIPT, scenes: SCRIPT.scenes.map((scene) => ({ ...scene, show: scene.show === "S5" ? "S1" : scene.show })) }],
    request_check: [{ kind: "video", reason: "" }, { kind: "cannot", reason: "I can't make songs." }],
    browser_plan: [{ actions: [{ type: "video" }] }],
  });
  const folder = mkdtempSync(join(work, "ui-"));
  const server = await startServer({
    apiKey: "test", profile: {}, site: site.url, headless: true, fetchFn: sarvam.fetchFn, desktop, videoFolder: folder,
  });
  const chrome = await chromium.launch();
  try {
    const page = await chrome.newPage();
    page.setDefaultTimeout(40_000);
    await page.goto(server.url);
    await page.getByRole("button", { name: "English" }).click();
    await page.getByRole("navigation").getByRole("button", { name: /^More/ }).click();
    await page.getByRole("menuitem", { name: "Other tasks" }).click();
    await page.getByText("How it works (optional)").click();
    await page.getByLabel("Add a README or PDF").setInputFiles({ name: "README.md", mimeType: "text/markdown", buffer: Buffer.from("The engine is written in C++.") });
    await page.getByLabel("Add a README or PDF").setInputFiles("samples/policy.pdf");
    await page.waitForFunction(() => document.querySelector<HTMLTextAreaElement>(".how textarea")!.value.includes("grace period"));
    await page.getByRole("button", { name: "Make a video" }).click();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Yes, go ahead" }).click();
    await page.getByText("You asked for", { exact: true }).waitFor();
    await page.getByText("Left out: prices").waitFor();
    await page.getByRole("textbox", { name: "Crowd Twin" }).first().fill("My own words.");
    await page.getByRole("textbox", { name: "Website → Crowd server" }).first().fill("My own label");
    await page.getByRole("button", { name: "Yes, go ahead" }).click();
    await page.getByRole("heading", { name: "Done" }).waitFor();
    assert.ok(sarvam.spoken.includes("My own words."));
    assert.match(sarvam.prompts.video_script![0]!, /<notes>[\s\S]*written in C\+\+[\s\S]*grace period/);
    const length = await page.locator("video").evaluate((video: HTMLVideoElement) => new Promise<number>((resolve, reject) => {
      if (video.readyState) resolve(video.duration);
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error("the video did not load"));
    }));
    assert.ok(length > 6);
    assert.equal((await fetch(`http://${server.host}/video?token=wrong`)).status, 404);
    assert.equal((await fetch(`http://${server.host}/notes?token=wrong`, { method: "POST" })).status, 403);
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
