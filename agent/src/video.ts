import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";
import type { Approval } from "./agent.ts";
import { launchArgs, type AgentBrowser, type PageElement } from "./browser.ts";
import { composePage, VIDEO_SIZE, type Cue } from "./compose.ts";
import type { Diagram } from "./diagram.ts";
import { cleanupFor, Explorer, findBox, MAX_STEPS, offeredSteps, planSteps, SITE_SIZE, usableSteps, type Shot } from "./explore.ts";
import type { Profile } from "./profile.ts";
import type { SarvamClient } from "./sarvam.ts";
import { askForBrief, askForDiagram, askForExtraSteps, askForScript, estimateSeconds, renderMaterial, type Scene } from "./storyboard.ts";
import { Traffic } from "./traffic.ts";

const run = promisify(execFile);
const VIDEO_DIR = join(homedir(), "Videos", "SarvamVerse");
const MAX_NOTES = 12_000;

export type VideoStage = "look" | "film" | "script" | "voice" | "record" | "join";

export interface ScriptLine {
  say: string;
  /** The tab or button this scene is about. */
  screen: string;
}

/** What the user checks before anything is spoken. */
export interface Review {
  /** What was asked for. The reason says why something can't be shown, and is null if it is covered. */
  items: { text: string; missing: string | null }[];
  avoid: string[];
  /** Seconds asked for, and the length expected from this script. */
  seconds: number;
  estimate: number;
  lines: ScriptLine[];
  /** Words in the diagram: first the boxes, then the arrows. */
  labels: { text: string; between: string }[];
  /** Set if the user's notes and the website disagree. */
  conflict: string;
}

export interface VideoOptions {
  client: SarvamClient;
  /** The website, already open. */
  browser: AgentBrowser;
  instruction: string;
  language: string;
  profile: Profile;
  signal: AbortSignal;
  /** What the user wrote about how the website works. */
  notes?: string;
  folder?: string;
  /** How long to film something that moves. Tests use less. */
  watchMs?: number;
  onStage(stage: VideoStage): void;
  approve(request: Approval): Promise<boolean>;
  /** Returns the sentences and diagram words to use, or null if the user says no. */
  review(review: Review): Promise<{ sentences: string[]; labels: string[] } | null>;
}

/** Returns the finished file, or null if the user declined. */
export async function makeVideo(options: VideoOptions): Promise<string | null> {
  const { client, browser, instruction, language, profile, signal } = options;
  const notes = (options.notes ?? "").trim().slice(0, MAX_NOTES);
  const { page } = browser;
  const work = await mkdtemp(join(tmpdir(), "sarvamverse-video-"));
  const traffic = new Traffic(page);
  const explorer = new Explorer(browser, traffic, work, signal, options.watchMs);
  let cleanup: PageElement | null = null;
  try {
    options.onStage("look");
    // Many websites draw themselves only after loading.
    await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
    await wait(1_500, undefined, { signal });
    const first = await browser.snapshot();
    const offered = offeredSteps(first.elements, browser.allowedHosts);
    const brief = await askForBrief(client, instruction, language, first, offered, profile, signal);
    const steps = planSteps(brief.steps, offered, brief.items.some(({ dataFlow }) => dataFlow));
    cleanup = cleanupFor(steps, first.elements);
    if (!(await agree(steps, cleanup, options))) return null;

    options.onStage("film");
    await page.setViewportSize(SITE_SIZE);
    // Loading again lets the traffic be watched from the very start.
    await page.goto(first.url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
    await traffic.quiet(12_000, signal);
    await wait(1_000, undefined, { signal });
    await explorer.overview(first.title || "Home");
    for (const step of steps) await explorer.press(step);
    if (explorer.shots.length <= MAX_STEPS) {
      const names = new Set(first.elements.map(({ role, name }) => `${role} ${name}`));
      const { elements } = await browser.snapshot();
      const fresh = offeredSteps(elements, browser.allowedHosts).filter(({ role, name }) => !names.has(`${role} ${name}`));
      const chosen = fresh.length
        ? (await askForExtraSteps(client, brief, steps.map(({ name }) => name), fresh, profile, signal)).map((id) => fresh[id - 1]!) : [];
      const extra = chosen.slice(0, MAX_STEPS + 1 - explorer.shots.length);
      if (extra.length) {
        const undo = cleanup ? null : cleanupFor(extra, elements);
        if (await agree(extra, undo, options)) {
          cleanup ??= undo;
          for (const step of extra) await explorer.press(step);
        }
      }
    }
    traffic.stop();
    await explorer.cleanUp(cleanup);

    options.onStage("script");
    const { shots } = explorer;
    const flows = traffic.flows();
    const material = renderMaterial(first.title, shots, flows, notes, profile);
    const sources = [first.title, ...shots.map(({ text }) => text), notes, instruction].join("\n");
    const { diagram, conflict } = brief.items.some(({ dataFlow }) => dataFlow)
      ? await askForDiagram(client, brief, material, sources, flows, signal) : { diagram: null, conflict: "" };
    const script = await askForScript(client, instruction, brief, material, sources, shots, diagram, signal);
    const checked = await options.review({
      items: brief.items.map(({ text, dataFlow }, i) => ({
        // Talking about data flow without the diagram is not what was asked for.
        text, missing: script.scenes.some(({ item }) => item === i + 1) && (!dataFlow || diagram) ? null : script.missing.find(({ item }) => item === i + 1)?.reason ?? "",
      })),
      avoid: brief.avoid, seconds: brief.seconds, estimate: Math.round(estimateSeconds(script.scenes, brief.language)),
      lines: script.scenes.map(({ say, shot, arrow }) => ({ say, screen: shot === null ? `${diagram!.arrows[arrow]!.label}` : shots[shot]!.name })),
      labels: diagram ? labelsOf(diagram) : [], conflict,
    });
    if (!checked) return null;
    const scenes = script.scenes.map((scene, i) => ({ ...scene, say: checked.sentences[i]?.trim() ?? "" })).filter(({ say }) => say);
    if (!scenes.length) return null;
    if (diagram) relabel(diagram, checked.labels);

    options.onStage("voice");
    const clips: { file: string; seconds: number }[] = [];
    for (const [i, { say }] of scenes.entries()) {
      const file = join(work, `voice-${i}.mp3`);
      await writeFile(file, await client.speak(say, brief.language, signal));
      clips.push({ file, seconds: await duration(file, signal) });
    }
    const timing = fit(clips.map(({ seconds }) => seconds), brief.seconds);

    options.onStage("record");
    const recording = await record(shots, scenes, diagram, clips.map(({ seconds }) => seconds / timing.tempo), timing.pause, work, signal);
    options.onStage("join");
    const finished = await joinVideo(recording, clips.map(({ file }) => file), timing.tempo, work, signal);
    signal.throwIfAborted();
    const folder = options.folder ?? VIDEO_DIR;
    await mkdir(folder, { recursive: true });
    const target = join(folder, `video-${new Date().toISOString().replace(/[:.]/g, "-")}${finished.slice(finished.lastIndexOf("."))}`);
    await copyFile(finished, target);
    return target;
  } finally {
    traffic.stop();
    // Whatever went wrong, don't leave the website running.
    await explorer.cleanUp(cleanup).catch(() => {});
    await rm(work, { recursive: true, force: true });
  }
}

/** Asks once about every button, including the one that puts things back. */
async function agree(steps: PageElement[], cleanup: PageElement | null, { browser, approve }: VideoOptions): Promise<boolean> {
  const unknown = usableSteps(steps, browser.allowedHosts).filter(({ role }) => role !== "link");
  if (!unknown.length) return true;
  const target = [...new Set([...unknown, ...(cleanup ? [cleanup] : [])].map(({ name }) => name))].join(" → ");
  return approve({
    site: browser.location, action: `Press ${target} for the video`, target, code: "unknown",
    reason: "I can't tell what these buttons do", values: [],
  });
}

function labelsOf({ nodes, arrows }: Diagram): Review["labels"] {
  const name = (id: string) => nodes.find((node) => node.id === id)!.name;
  return [...nodes.map((node) => ({ text: node.name, between: "" })), ...arrows.map(({ label, from, to }) => ({ text: label, between: `${name(from)} → ${name(to)}` }))];
}

function relabel({ nodes, arrows }: Diagram, labels: string[]) {
  nodes.forEach((node, i) => { node.name = labels[i]?.trim().slice(0, 40) || node.name; });
  arrows.forEach((arrow, i) => { arrow.label = labels[nodes.length + i]?.trim().slice(0, 48) || arrow.label; });
}

/** Pauses and a slightly faster or slower voice bring the video to the length asked for. */
export function fit(clips: number[], seconds: number): { pause: number; tempo: number } {
  const voice = clips.reduce((sum, clip) => sum + clip, 0);
  const pause = Math.min(0.9, Math.max(0.25, (seconds - voice) / clips.length));
  const tempo = Math.min(1.15, Math.max(0.9, voice / Math.max(1, seconds - pause * clips.length)));
  return { pause, tempo };
}

interface Recording {
  file: string;
  seconds: number;
  /** When each voice clip starts. */
  starts: number[];
}

export function cuesFor(shots: Shot[], scenes: Scene[], times: number[]): Cue[] {
  const seen = new Set<number>();
  return scenes.map(({ shot, arrow, say, point }, i): Cue => {
    const ms = times[i]!;
    if (shot === null) return { kind: "diagram", say, ms, arrow };
    const isStart = scenes[i - 1]?.shot !== shot;
    let run = 0;
    for (let j = i; scenes[j]?.shot === shot; j++) run += times[j]!;
    const again = seen.has(shot);
    seen.add(shot);
    return { kind: "site", say, ms, shot, run: isStart ? run : null, again: isStart && again, box: findBox(shots[shot]!.boxes, point) };
  });
}

/** Films a page that plays the pieces, the diagram and the captions in order. */
async function record(
  shots: Shot[], scenes: Scene[], diagram: Diagram | null, voices: number[], pause: number, work: string, signal: AbortSignal,
): Promise<Recording> {
  const page = join(work, "compose.html");
  await writeFile(page, composePage(shots, shots.map(({ file }) => basename(file)), diagram));
  const browser = await chromium.launch({ headless: true, args: launchArgs(true) });
  const stop = () => void browser.close().catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    const tab = await browser.newPage({ viewport: VIDEO_SIZE });
    await tab.goto(pathToFileURL(page).href);
    await tab.evaluate("ready");
    const cues = cuesFor(shots, scenes, voices.map((seconds) => (seconds + pause) * 1000));
    const file = join(work, "screen.webm");
    await tab.screencast.start({ path: file, size: VIDEO_SIZE, quality: 95 });
    const began = performance.now();
    const elapsed = () => (performance.now() - began) / 1000;
    const starts: number[] = [];
    for (const cue of cues) {
      await tab.evaluate((next) => (window as unknown as { play(cue: Cue): void }).play(next), cue);
      starts.push(elapsed());
      await wait(cue.ms, undefined, { signal });
    }
    const seconds = elapsed();
    await tab.screencast.stop();
    return { file, seconds, starts };
  } finally {
    signal.removeEventListener("abort", stop);
    await browser.close().catch(() => {});
    signal.throwIfAborted();
  }
}

async function joinVideo(recording: Recording, voices: string[], tempo: number, work: string, signal: AbortSignal): Promise<string> {
  // Each clip is placed at the moment its scene really began, so slow drawing can't break the timing.
  const delayed = voices.map((_, i) => `[${i + 1}:a]atempo=${tempo.toFixed(3)},adelay=${Math.round(recording.starts[i]! * 1000)}:all=1[a${i}]`);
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
    return await encode("video.mp4", ["-c:v", "libopenh264", "-b:v", "6M", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-movflags", "+faststart"]);
  } catch (error) {
    signal.throwIfAborted();
    // Some Fedora installs only have a placeholder for this MP4 encoder.
    console.error(`MP4 could not be made, so the video is saved as WebM: ${String((error as { stderr?: string }).stderr || error).trim().split("\n").at(-1)}`);
    return encode("video.webm", ["-c:v", "copy", "-c:a", "libopus"]).catch(() => { throw error; });
  }
}

export async function duration(file: string, signal?: AbortSignal): Promise<number> {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { signal });
  const seconds = Number(stdout);
  if (!(seconds > 0)) throw new Error("A voice clip could not be read");
  return seconds;
}
