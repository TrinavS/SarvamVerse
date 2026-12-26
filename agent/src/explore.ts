import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { AgentBrowser, PageElement } from "./browser.ts";
import { assess } from "./safety.ts";
import type { Traffic } from "./traffic.ts";

export const SITE_SIZE = { width: 1600, height: 900 };
export const MAX_STEPS = 8;
const STARTS = /\b(start|run|play|launch|simulate|begin)\b/i;
const ENDS = /^(reset|stop)\b/i;
const STARTER = /^(start|run|launch)\b/i;
/** A video only looks, so nothing that changes the user's work is pressed. */
const CHANGES = /^(edit|save|add|new|create|upload|import|export|download|draw|configure|clear|evacuate|pause|undo)\b/i;
const VIEWS = /\b(view|map|heat ?map|top|2d|3d|chart|graph|dashboard|layers?|overview|results?|stats|statistics|live)\b/i;
const CLOSES = /^(close|dismiss|back|done|×|x|✕)$/i;

export interface Box { text: string; x: number; y: number; width: number; height: number }

/** One piece of film: the page before a click, the click, and what happened. */
export interface Shot {
  name: string;
  file: string;
  seconds: number;
  click: { x: number; y: number; at: number } | null;
  /** Where words are on screen, to zoom in on them. */
  boxes: Box[];
  text: string;
  moving: boolean;
  /** Seconds until the screen had finished loading. */
  ready: number;
}

const known = (element: PageElement) => `${element.role} ${element.name}`;

/** Buttons that may be pressed for a video. Anything that submits, pays, deletes or leaves is left out. */
export function usableSteps(elements: PageElement[], hosts: ReadonlySet<string>): PageElement[] {
  return elements.filter((element) => {
    if (!element.name || element.disabled || !["button", "link", "tab", "menuitem", "checkbox", "radio"].includes(element.role)) return false;
    if (CHANGES.test(element.name.trim())) return false;
    const verdict = assess({ type: "click", id: 1, value: null }, element, hosts);
    return verdict.decision === "allow" || (verdict.decision === "approve" && verdict.code === "unknown");
  });
}

/** What the model may choose from. Putting things back is done by code, at the end. */
export function offeredSteps(elements: PageElement[], hosts: ReadonlySet<string>): PageElement[] {
  return usableSteps(elements, hosts).filter(({ name }, i, all) => !ENDS.test(name.trim()) && all.findIndex((other) => other.name === name) === i);
}

/**
 * The model tends to miss the interesting buttons, so code makes sure of two things: what can be started
 * is started first, and its other views are shown while it runs. The user still has to agree.
 */
export function planSteps(chosen: PageElement[], offered: PageElement[], needsStart: boolean): PageElement[] {
  const start = chosen.find(({ name }) => STARTER.test(name)) ??
    (needsStart ? offered.find(({ role, name }) => role === "button" && STARTER.test(name)) : undefined);
  const views = offered.filter((step) => step !== start && (step.role === "checkbox" || VIEWS.test(step.name)));
  const rest = chosen.filter((step) => step !== start && !views.includes(step) && !(start && STARTER.test(step.name)));
  return [...(start ? [start] : []), ...views.slice(0, 4), ...rest].slice(0, MAX_STEPS);
}

/** The button that puts things back, if one of the steps starts something. */
export function cleanupFor(steps: PageElement[], elements: PageElement[]): PageElement | null {
  if (!steps.some(({ role, name }) => role === "button" && STARTS.test(name))) return null;
  return elements.find(({ role, name }) => role === "button" && ENDS.test(name.trim())) ?? null;
}

export class Explorer {
  readonly shots: Shot[] = [];
  private readonly browser: AgentBrowser;
  private readonly traffic: Traffic;
  private readonly work: string;
  private readonly signal: AbortSignal;
  private readonly watchMs: number;
  private started = false;

  constructor(browser: AgentBrowser, traffic: Traffic, work: string, signal: AbortSignal, watchMs = 8_000) {
    this.browser = browser;
    this.traffic = traffic;
    this.work = work;
    this.signal = signal;
    this.watchMs = watchMs;
  }

  /** Films the first screen. */
  async overview(name: string) {
    await this.film(name, null);
  }

  /** Presses one button while filming. Steps that do nothing are dropped. */
  async press(wanted: PageElement): Promise<boolean> {
    this.signal.throwIfAborted();
    const { elements } = await this.browser.snapshot();
    const id = elements.findIndex((element) => known(element) === known(wanted)) + 1;
    // The page may have changed since the user agreed, so check the rules again.
    if (!id || !usableSteps([elements[id - 1]!], this.browser.allowedHosts).length) return false;
    if (!(await this.uncover(id))) return false;
    if (STARTS.test(wanted.name)) this.started = true;
    return this.film(wanted.name, id);
  }

  /** Closes a pop-up that covers the button. */
  private async uncover(id: number): Promise<boolean> {
    if (await this.browser.reachable(id)) return true;
    await this.browser.page.keyboard.press("Escape");
    await this.pause(500);
    if (await this.browser.reachable(id)) return true;
    const { elements } = await this.browser.snapshot();
    const close = elements.findIndex(({ role, name }) => role === "button" && CLOSES.test(name.trim())) + 1;
    if (close) await this.browser.execute({ type: "click", id: close, value: null });
    await this.pause(500);
    return this.browser.reachable(id);
  }

  /** Puts the website back, even if the video was stopped. */
  async cleanUp(button: PageElement | null) {
    if (!button || !this.started) return;
    this.started = false;
    const { elements } = await this.browser.snapshot();
    const id = elements.findIndex((element) => known(element) === known(button)) + 1;
    if (id) await this.uncover(id).catch(() => {});
    if (id) await this.browser.execute({ type: "click", id, value: null });
  }

  private async film(name: string, id: number | null): Promise<boolean> {
    const { page } = this.browser;
    const file = join(this.work, `shot-${this.shots.length}-${Date.now()}.webm`);
    const place = id === null ? null : await this.browser.centre(id);
    if (id !== null && !place) return false;
    // Buttons often change colour under the pointer, which must not count as a result.
    if (place) await page.mouse.move(place.x, place.y);
    await this.pause(200);
    const before = await page.screenshot({ timeout: 5_000 });
    await page.screencast.start({ path: file, size: SITE_SIZE, quality: 95 });
    const began = performance.now();
    const elapsed = () => (performance.now() - began) / 1000;
    let click: Shot["click"] = null;
    let worked = true;
    let moving = false;
    let ready = 0;
    try {
      if (id !== null) {
        await this.pause(1_300);
        this.traffic.step = `pressing "${name}"`;
        click = { ...place!, at: elapsed() };
        const { ok, detail } = await this.browser.execute({ type: "click", id, value: null });
        await this.pause(1_500);
        await this.traffic.quiet(10_000, this.signal);
        ready = elapsed();
        const same = before.equals(await page.screenshot({ timeout: 5_000 }));
        worked = ok && !(same && detail.includes("no visible change"));
      }
      if (worked) {
        const one = await page.screenshot({ timeout: 5_000 });
        await this.pause(600);
        moving = !one.equals(await page.screenshot({ timeout: 5_000 }));
        await this.pause(moving ? this.watchMs : 1_000);
      }
    } finally {
      await page.screencast.stop().catch(() => {});
    }
    if (!worked) return false;
    // Side panels often explain more than the main part, so take all the words on the page.
    const text = await page.evaluate(() => [...document.querySelectorAll("select")].reduce(
      (all, select) => (select.innerText ? all.replace(select.innerText, "") : all), document.body.innerText)).then((all) => all.slice(0, 8_000));
    this.shots.push({ name, file, seconds: elapsed(), click, boxes: await page.evaluate(findBoxes), text, moving, ready });
    return true;
  }

  private pause(milliseconds: number) {
    return wait(milliseconds, undefined, { signal: this.signal });
  }
}

/** Runs in the page: short texts that are really visible, and the main picture if there is one. */
function findBoxes(): Box[] {
  const boxes: Box[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("body *")) {
    if (boxes.length >= 250) break;
    const picture = el.matches("canvas,video,main img") && el.clientWidth * el.clientHeight > innerWidth * innerHeight * 0.2;
    const own = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim());
    if ((!picture && !own) || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const { left, top, width, height } = el.getBoundingClientRect();
    if (width < 4 || height < 4 || left < 0 || top < 0 || left + width > innerWidth + 1 || top + height > innerHeight + 1) continue;
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    if (!picture && hit && !el.contains(hit) && !hit.contains(el)) continue;
    const text = picture ? "main picture" : (el.innerText ?? "").replace(/\s+/g, " ").trim();
    if (text && text.length <= 160) boxes.push({ text, x: left, y: top, width, height });
  }
  return boxes;
}

/** The smallest box that holds these words. */
export function findBox(boxes: Box[], words: string): Box | null {
  const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
  const wanted = plain(words);
  if (!wanted) return null;
  return boxes.filter(({ text }) => plain(text).includes(wanted)).sort((a, b) => a.text.length - b.text.length || a.width * a.height - b.width * b.height)[0] ?? null;
}
