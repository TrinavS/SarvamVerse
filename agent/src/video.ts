import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";
import type { Approval } from "./agent.ts";
import { AgentBrowser, type PageElement, type Snapshot } from "./browser.ts";
import type { Profile } from "./profile.ts";
import { assess } from "./safety.ts";
import type { SarvamClient } from "./sarvam.ts";
import { askForBrief, askForScenes, type Scene } from "./storyboard.ts";

const run = promisify(execFile);
const VIDEO_DIR = join(homedir(), "Videos", "SarvamVerse");
const SIZE = { width: 1280, height: 720 };
const PAUSE_MS = 450;

export type VideoStage = "look" | "script" | "voice" | "record" | "join";

export interface ScriptLine {
  say: string;
  /** The tab or button this scene is about. */
  screen: string;
}

export interface VideoOptions {
  client: SarvamClient;
  /** The website, already open. */
  browser: AgentBrowser;
  instruction: string;
  language: string;
  profile: Profile;
  signal: AbortSignal;
  folder?: string;
  onStage(stage: VideoStage): void;
  approve(request: Approval): Promise<boolean>;
  /** Shows the script. Returns the sentences to speak, or null if the user says no. */
  review(script: ScriptLine[]): Promise<string[] | null>;
}

interface Screen {
  name: string;
  /** Opens this screen from the first one. The first screen has none. */
  opener: PageElement | null;
  snapshot: Snapshot;
}

/** Returns the finished file, or null if the user declined. */
export async function makeVideo(options: VideoOptions): Promise<string | null> {
  const { client, browser, instruction, language, profile, signal } = options;
  const startUrl = browser.page.url();

  options.onStage("look");
  const first = await browser.snapshot();
  const brief = await askForBrief(client, instruction, language, first, profile, signal);
  const openers = await chooseOpeners(brief.open.map((id) => first.elements[id - 1]!), options);
  if (!openers) return null;
  const screens: Screen[] = [{ name: first.title || "Home", opener: null, snapshot: first }];
  for (const opener of openers) {
    signal.throwIfAborted();
    // A screen that doesn't open is left out, so the script can't describe it.
    if (!(await openScreen(browser, startUrl, opener))) continue;
    screens.push({ name: opener.name, opener, snapshot: await browser.snapshot() });
  }

  options.onStage("script");
  const scenes = await askForScenes(client, instruction, brief, screens, profile, signal);
  const sentences = await options.review(scenes.map(({ say, screen }) => ({ say, screen: screens[screen]!.name })));
  if (!sentences) return null;
  const script = scenes.map((scene, i) => ({ ...scene, say: sentences[i]?.trim() ?? "" })).filter(({ say }) => say);
  if (!script.length) return null;

  const work = await mkdtemp(join(tmpdir(), "sarvamverse-video-"));
  try {
    options.onStage("voice");
    const clips: { file: string; seconds: number }[] = [];
    for (const [i, { say }] of script.entries()) {
      const file = join(work, `voice-${i}.mp3`);
      await writeFile(file, await client.speak(say, brief.language, signal));
      clips.push({ file, seconds: await duration(file, signal) });
    }
    options.onStage("record");
    const recording = await record(startUrl, browser.allowedHosts, screens, script, clips, join(work, "screen.webm"), signal);
    options.onStage("join");
    const finished = await joinVideo(recording, clips.map(({ file }) => file), work, signal);
    signal.throwIfAborted();
    const folder = options.folder ?? VIDEO_DIR;
    await mkdir(folder, { recursive: true });
    const target = join(folder, `video-${new Date().toISOString().replace(/[:.]/g, "-")}${finished.slice(finished.lastIndexOf("."))}`);
    await copyFile(finished, target);
    return target;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Drops anything risky, and asks once about buttons whose effect isn't known. Null means the user said no. */
async function chooseOpeners(wanted: PageElement[], { browser, approve }: VideoOptions): Promise<PageElement[] | null> {
  // Clicking a text field opens nothing.
  const verdicts = wanted.filter(({ role }) => ["button", "link", "tab", "menuitem"].includes(role)).map((element) => ({
    element, verdict: assess({ type: "click", id: 1, value: null }, element, browser.allowedHosts),
  }));
  const usable = verdicts.filter(({ verdict }) =>
    verdict.decision === "allow" || (verdict.decision === "approve" && verdict.code === "unknown"));
  const unknown = usable.filter(({ verdict }) => verdict.decision === "approve").map(({ element }) => element.name);
  if (unknown.length) {
    const target = unknown.join(", ");
    const approved = await approve({
      site: browser.location, action: `Open ${target} for the video`, target, code: "unknown",
      reason: "I can't tell what these buttons do", values: [],
    });
    if (!approved) return null;
  }
  return usable.map(({ element }) => element);
}

async function openScreen(browser: AgentBrowser, startUrl: string, opener: PageElement): Promise<boolean> {
  const click = async () => {
    const { elements } = await browser.snapshot();
    const id = elements.findIndex(({ role, name }) => role === opener.role && name === opener.name) + 1;
    return id > 0 && (await browser.execute({ type: "click", id, value: null })).ok;
  };
  if (await click()) return true;
  // The button may only exist on the first screen.
  await browser.page.goto(startUrl, { waitUntil: "domcontentloaded" });
  return click();
}

interface Recording {
  file: string;
  seconds: number;
  /** When each voice clip starts. */
  starts: number[];
}

async function record(
  startUrl: string, hosts: ReadonlySet<string>, screens: Screen[], script: Scene[],
  clips: { seconds: number }[], file: string, signal: AbortSignal,
): Promise<Recording> {
  const browser = await AgentBrowser.open(startUrl, { headless: true, allowedHosts: [...hosts] });
  const stop = () => void browser.close().catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    const { page } = browser;
    await page.setViewportSize(SIZE);
    await page.waitForLoadState("load", { timeout: 8_000 }).catch(() => {});
    await page.screencast.start({ path: file, size: SIZE, quality: 90 });
    const began = performance.now();
    const elapsed = () => (performance.now() - began) / 1000;
    const starts: number[] = [];
    let current = 0;
    for (const [i, scene] of script.entries()) {
      if (scene.screen !== current) {
        const { opener } = screens[scene.screen]!;
        if (!opener) await page.goto(startUrl, { waitUntil: "domcontentloaded" });
        else if (!(await openScreen(browser, startUrl, opener))) throw new Error(`${opener.name} did not open while recording`);
        current = scene.screen;
      }
      const milliseconds = clips[i]!.seconds * 1000;
      await page.evaluate(stageScene, { say: scene.say, point: scene.point, milliseconds });
      starts.push(elapsed());
      await wait(milliseconds + PAUSE_MS, undefined, { signal });
    }
    const seconds = elapsed();
    await page.screencast.stop();
    return { file, seconds, starts };
  } finally {
    signal.removeEventListener("abort", stop);
    await browser.close().catch(() => {});
    signal.throwIfAborted();
  }
}

/** Runs in the page: shows the caption, and highlights the words or slowly scrolls. */
function stageScene({ say, point, milliseconds }: { say: string; point: string; milliseconds: number }) {
  document.querySelectorAll("[data-sarvamverse]").forEach((old) => old.remove());
  const add = (styles: Partial<CSSStyleDeclaration>) => {
    const box = document.createElement("div");
    box.dataset.sarvamverse = "";
    Object.assign(box.style, { position: "fixed", zIndex: "2147483647", pointerEvents: "none", boxSizing: "border-box", ...styles });
    document.documentElement.append(box);
    return box;
  };
  add({
    left: "0", right: "0", bottom: "0", padding: "14px 60px", background: "rgba(15, 20, 32, .88)", color: "#fff",
    font: "500 21px/1.45 'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans Tamil', sans-serif", textAlign: "center",
  }).textContent = say;

  const wanted = point.replace(/\s+/g, " ").trim().toLowerCase();
  const matches = wanted
    ? [...document.body.querySelectorAll<HTMLElement>("*")].filter((el) =>
      el.checkVisibility() && (el.innerText ?? "").replace(/\s+/g, " ").toLowerCase().includes(wanted))
    : [];
  // The last match is the innermost element that holds the words.
  const target = matches.at(-1);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    const ring = add({ border: "4px solid #f0a020", borderRadius: "8px", transition: "opacity .3s", opacity: "0" });
    const follow = () => {
      if (!ring.isConnected) return;
      const { left, top, width, height } = target.getBoundingClientRect();
      Object.assign(ring.style, {
        left: `${left - 8}px`, top: `${top - 8}px`, width: `${width + 16}px`, height: `${height + 16}px`, opacity: "1",
      });
      requestAnimationFrame(follow);
    };
    follow();
    return;
  }
  const from = scrollY;
  const distance = Math.min(document.documentElement.scrollHeight - innerHeight - from, innerHeight * 0.6);
  if (distance <= 0) return;
  const began = performance.now();
  const scroll = (now: number) => {
    const part = Math.min(1, (now - began) / milliseconds);
    scrollTo({ top: from + distance * part, behavior: "instant" });
    if (part < 1) requestAnimationFrame(scroll);
  };
  requestAnimationFrame(scroll);
}

async function joinVideo(recording: Recording, voices: string[], work: string, signal: AbortSignal): Promise<string> {
  // Each clip is placed at the moment its scene really began, so slow pages can't break the timing.
  const delayed = voices.map((_, i) => `[${i + 1}:a]adelay=${Math.round(recording.starts[i]! * 1000)}:all=1[a${i}]`);
  const mix = `${voices.map((_, i) => `[a${i}]`).join("")}amix=inputs=${voices.length}:normalize=0,apad[voice]`;
  const encode = async (name: string, codecs: string[]) => {
    const file = join(work, name);
    await run("ffmpeg", [
      "-y", "-v", "error", "-i", recording.file, ...voices.flatMap((voice) => ["-i", voice]),
      "-filter_complex", [...delayed, mix].join(";"), "-map", "0:v", "-map", "[voice]",
      "-t", recording.seconds.toFixed(2), ...codecs, file,
    ], { signal });
    return file;
  };
  try {
    return await encode("video.mp4", ["-c:v", "libopenh264", "-b:v", "3M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart"]);
  } catch (error) {
    signal.throwIfAborted();
    // Some Fedora installs only have a placeholder for this MP4 encoder.
    return encode("video.webm", ["-c:v", "copy", "-c:a", "libopus"]).catch(() => { throw error; });
  }
}

export async function duration(file: string, signal?: AbortSignal): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { signal });
  const seconds = Number(stdout);
  if (!(seconds > 0)) throw new Error("A voice clip could not be read");
  return seconds;
}
