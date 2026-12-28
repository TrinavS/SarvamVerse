import { chromium, type Browser, type BrowserContext, type ElementHandle, type Page } from "playwright";
import type { Action } from "./actions.ts";
import { egressProxy } from "./egress.ts";
import { isBlockedHostname, isPublicWebsiteHost } from "./netguard.ts";
import type { Surface } from "./surface.ts";
import { isAllowedUrl, isSensitive } from "./safety.ts";

export interface PageElement {
  role: string;
  name: string;
  /** The HTML name and id, used only for local safety checks. */
  fieldName: string;
  inputType: string;
  autocomplete: string;
  required: boolean;
  disabled: boolean;
  filled: boolean;
  checked: boolean;
  /** The question a radio or checkbox belongs to. */
  group: string;
  submits: boolean;
  /** Submits a plain search form, which only opens a results page. */
  searches: boolean;
  href: string;
  options: string[];
  /** Set only by our own desktop code for controls known to be harmless, never for websites. */
  trusted?: boolean;
}

export interface Snapshot {
  url: string;
  title: string;
  text: string;
  elements: PageElement[];
}

export interface FormValue {
  label: string;
  value: string;
  /** Required but still empty. */
  missing: boolean;
}

export interface Outcome {
  ok: boolean;
  detail: string;
  /** This step normally completes a task, such as saving a note. */
  final?: boolean;
}

type Handle = ElementHandle<HTMLElement>;

/** Hidden browsers draw 3D without the graphics card unless asked, at about 6 pictures a second instead of 60. */
export const GPU = ["--use-angle=gl-egl", "--enable-gpu", "--ignore-gpu-blocklist"];

/** Flags for containers and hosts such as Render: no GPU, a small /dev/shm and no Chromium sandbox helper. */
export function launchArgs(headless: boolean): string[] {
  if (process.env.CONTAINER || process.env.RENDER) return ["--no-sandbox", "--disable-dev-shm-usage"];
  return headless ? GPU : [];
}

const ACTION_TIMEOUT_MS = 5_000;
const MAX_ELEMENTS = 80;
/** Article pages have hundreds of links, and every one costs tokens. */
const MAX_LINKS = 45;
const TEXT_LIMIT = 1_500;
const FULL_TEXT_LIMIT = 6_000;

export class AgentBrowser implements Surface {
  private handles: Handle[] = [];
  private notices: string[] = [];
  /** True only while an action the user approved is running. */
  private approved = false;
  readonly page: Page;
  readonly allowedHosts: ReadonlySet<string>;
  private readonly browser: Browser;

  private constructor(browser: Browser, page: Page, allowedHosts: ReadonlySet<string>) {
    this.browser = browser;
    this.page = page;
    this.allowedHosts = allowedHosts;
  }

  static async open(startUrl: string, options: { headless?: boolean; allowedHosts?: string[]; publicOnly?: boolean } = {}) {
    const hosts = new Set([new URL(startUrl).host, ...(options.allowedHosts ?? [])]);
    const headless = options.headless ?? false;
    const browser = await chromium.launch({
      headless,
      // WebRTC must not open its own connections around the proxy.
      args: [...launchArgs(headless), ...(options.publicOnly ? ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] : [])],
      ...(options.publicOnly ? { proxy: { server: await egressProxy(), bypass: "<-loopback>" } } : {}),
    });
    try {
      const context = await browser.newContext({ serviceWorkers: "block" });
      const page = await context.newPage();
      const self = new AgentBrowser(browser, page, hosts);
      await self.guard(context, options.publicOnly === true);
      await page.goto(startUrl, { waitUntil: "domcontentloaded" });
      return self;
    } catch (error) {
      await browser.close();
      throw error;
    }
  }

  get location(): string {
    return new URL(this.page.url()).host;
  }

  close(): Promise<void> {
    return this.browser.close();
  }

  /** Second line of defence, below the risk rules: blocks navigation the page starts itself. */
  private async guard(context: BrowserContext, publicOnly: boolean) {
    await context.route("**/*", async (route) => {
      const request = route.request();
      const address = request.url();
      // A public page must not be able to reach loopback, LAN, metadata or file URLs.
      if (publicOnly && /^https?:/i.test(address)) {
        const host = new URL(address).hostname;
        if (isBlockedHostname(host) || !(await isPublicWebsiteHost(host))) {
          this.notices.push("Blocked a request to a private address");
          return route.abort();
        }
      } else if (publicOnly && !/^(?:data|blob|about):/i.test(address)) {
        return route.abort();
      }
      if (!request.isNavigationRequest()) return route.continue();
      let main = true;
      try {
        main = request.frame() === this.page.mainFrame();
      } catch {
        // The frame isn't ready for a brand new tab. Treat it as a main frame.
      }
      if (!main) return route.continue();
      if (!isAllowedUrl(address, this.allowedHosts)) {
        this.notices.push("Blocked a move to another website");
        return route.abort();
      }
      if (request.method() !== "GET" && !this.approved) {
        this.notices.push("Blocked a form submission that was not approved");
        return route.abort();
      }
      return route.continue();
    });
    this.page.on("popup", (popup) => {
      this.notices.push("Closed a new tab the page opened");
      void popup.close().catch(() => {});
    });
    this.page.on("dialog", (dialog) => {
      this.notices.push(`The page showed a message: ${dialog.message().slice(0, 200)}`);
      void (this.approved ? dialog.accept() : dialog.dismiss()).catch(() => {});
    });
  }

  /** A small picture for the user's own screen. It is never sent to Sarvam. */
  async picture(): Promise<string | null> {
    const image = await this.page.screenshot({ type: "jpeg", quality: 60, timeout: 3_000 }).catch(() => null);
    return image && image.toString("base64");
  }

  takeNotices(): string[] {
    return this.notices.splice(0);
  }

  async snapshot(fullText = false): Promise<Snapshot> {
    // Redirects can slip past request interception, so check where we ended up.
    if (!isAllowedUrl(this.page.url(), this.allowedHosts)) {
      throw new Error("The browser left the task's website");
    }
    const old = this.handles;
    this.handles = [];
    await Promise.all(old.map((handle) => handle.dispose().catch(() => {})));

    const elements: PageElement[] = [];
    for (const frame of this.page.frames()) {
      if (elements.length >= MAX_ELEMENTS) break;
      try {
        const list = await frame.evaluateHandle(collectElements, { limit: MAX_ELEMENTS - elements.length, links: MAX_LINKS });
        const info = await list.evaluate((items) => items.map((item) => item.info));
        const nodes = await list.evaluateHandle((items) => items.map((item) => item.node));
        const properties = await nodes.getProperties();
        const handles = info.map((_, i) => properties.get(String(i))?.asElement() as Handle | null);
        await Promise.all([list.dispose(), nodes.dispose()]);
        info.forEach((item, i) => {
          const handle = handles[i];
          if (!handle) return;
          elements.push(item);
          this.handles.push(handle);
        });
      } catch (error) {
        // An iframe can vanish while being read. The main page must be readable.
        if (frame === this.page.mainFrame()) throw error;
      }
    }
    // Dropdown options are already listed with their element, so don't send them twice.
    // Large sites start with menus, so prefer the main content plus any messages outside it.
    const text = await this.page.evaluate(() => {
      const main = document.querySelector<HTMLElement>("main,[role=main]");
      const parts = main?.innerText.trim()
        ? [...document.querySelectorAll<HTMLElement>("[role=alert],[role=dialog],dialog[open]")]
          .filter((el) => !main.contains(el) && el.checkVisibility()).concat(main)
        : [document.body];
      return [...document.querySelectorAll("select")].reduce(
        (all, select) => (select.innerText ? all.replace(select.innerText, "") : all),
        parts.map((part) => part?.innerText ?? "").join("\n"),
      );
    });
    return {
      url: this.page.url(),
      title: await this.page.title(),
      text: text.replace(/\s*\n\s*/g, "\n").replace(/[ \t]+/g, " ").trim()
        .slice(0, fullText ? FULL_TEXT_LIMIT : TEXT_LIMIT),
      elements,
    };
  }

  /** Changes when elements appear, vanish or are renamed, but not when a value is typed. */
  async fingerprint(): Promise<string> {
    const parts = [this.page.url()];
    for (const frame of this.page.frames()) {
      const items = await frame
        .evaluate(collectElements, { limit: MAX_ELEMENTS, links: MAX_LINKS })
        .then((list) => list.map(({ info }) => `${info.role}:${info.name}:${info.disabled}`))
        .catch(() => ["unreadable"]);
      parts.push(...items);
    }
    return parts.join("\n");
  }

  /** Reads the live values that a click would submit, for the approval card. */
  async formValues(id: number): Promise<FormValue[]> {
    const handle = this.handles[id - 1];
    if (!handle) return [];
    const fields = await handle.evaluate((node) => {
      const form = (node as HTMLButtonElement).form ?? node.closest("form");
      if (!form) return [];
      return [...form.elements].flatMap((field) => {
        if (
          !(field instanceof HTMLInputElement || field instanceof HTMLSelectElement ||
            field instanceof HTMLTextAreaElement) ||
          ["submit", "button", "reset", "image"].includes(field.type)
        ) return [];
        const toggle = field.type === "checkbox" || field.type === "radio";
        const missing = field.validity.valueMissing;
        if (toggle && !(field as HTMLInputElement).checked && !missing) return [];
        const labelCopy = field.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
        labelCopy?.querySelectorAll("input,select,textarea").forEach((control) => control.remove());
        const label = field.getAttribute("aria-label") ||
          labelCopy?.textContent?.replace(/\s+/g, " ").trim() ||
          field.getAttribute("placeholder") || field.name || "Unnamed field";
        const value = field instanceof HTMLSelectElement
          ? [...field.selectedOptions].map((option) => option.label).join(", ")
          : toggle ? (missing ? "" : "Selected") : field.value;
        if (field.type === "radio" && !missing) {
          const legend = field.closest("fieldset")?.querySelector("legend")?.textContent?.trim();
          return [{
            label: legend || field.name || "Choice", value: label, missing: missing as boolean, inputType: "radio" as string, autocomplete: "",
            fieldName: field.name,
          }];
        }
        return [{
          label: field.type === "hidden" ? `${label} (hidden)` : label,
          value,
          missing,
          inputType: field.type,
          autocomplete: field.autocomplete,
          fieldName: `${field.name} ${field.id}`,
        }];
      });
    });
    return fields.map(({ label, value, missing, inputType, autocomplete, fieldName }) => {
      const secret = isSensitive({ ...EMPTY, name: label, inputType, autocomplete, fieldName });
      return { label, value: secret && value ? "••••" : value, missing };
    });
  }

  async execute(action: Action, options: { approved?: boolean } = {}): Promise<Outcome> {
    this.approved = options.approved ?? false;
    try {
      return await this.dispatch(action);
    } catch (error) {
      const message = error instanceof Error ? error.message.split("\n")[0]! : String(error);
      return { ok: false, detail: message };
    } finally {
      this.approved = false;
    }
  }

  private async dispatch(action: Action): Promise<Outcome> {
    const value = action.value ?? "";
    switch (action.type) {
      case "navigate":
        await this.page.goto(value, { waitUntil: "domcontentloaded" });
        return { ok: true, detail: "page opened" };
      case "scroll":
        await this.page.mouse.wheel(0, value === "up" ? -700 : 700);
        await this.settle();
        return { ok: true, detail: "scrolled" };
      case "fill": {
        const handle = this.handle(action.id);
        await handle.fill(value, { timeout: ACTION_TIMEOUT_MS });
        const misfit = await handle.evaluate((node) => (node as HTMLInputElement).validity?.typeMismatch === true);
        if (misfit) {
          await handle.fill("", { timeout: ACTION_TIMEOUT_MS });
          return { ok: false, detail: "that value does not fit this kind of field, so it was left empty" };
        }
        const actual = await handle.evaluate((node) =>
          "value" in node ? String(node.value) : (node.textContent ?? ""));
        await this.settle();
        // Sites often reformat phone numbers and dates, so ignore punctuation.
        const same = plain(actual) === plain(value);
        return { ok: same, detail: same ? "filled" : "the field did not keep the value" };
      }
      case "select": {
        const handle = this.handle(action.id);
        const label = await handle.evaluate((node, wanted) => {
          const options = [...((node as HTMLSelectElement).options ?? [])];
          const norm = (text: string) => text.trim().toLowerCase();
          return options.find((o) => norm(o.label) === norm(wanted) || norm(o.value) === norm(wanted))?.label;
        }, value);
        if (label === undefined) return { ok: false, detail: "that option is not in the list" };
        await handle.selectOption({ label }, { timeout: ACTION_TIMEOUT_MS });
        const actual = await handle.evaluate((node) => (node as HTMLSelectElement).selectedOptions[0]?.label);
        await this.settle();
        return { ok: actual === label, detail: actual === label ? "selected" : "the choice did not stay" };
      }
      case "click": {
        const before = await this.fingerprint();
        const textBefore = await this.bodyText();
        const handle = this.handle(action.id);
        const toggled = await handle.evaluate((node) =>
          node instanceof HTMLInputElement && ["checkbox", "radio"].includes(node.type) ? node.checked : null);
        await handle.click({ timeout: ACTION_TIMEOUT_MS });
        await this.settle();
        if (toggled !== null) {
          const now = await handle.evaluate((node) => (node as HTMLInputElement).checked).catch(() => null);
          return { ok: true, detail: now ? "ticked" : "unticked" };
        }
        const changed = before !== (await this.fingerprint()) || textBefore !== (await this.bodyText());
        return { ok: true, detail: changed ? "clicked, the page changed" : "clicked, no visible change" };
      }
      default:
        throw new Error(`${action.type} is not a browser action`);
    }
  }

  /** False if something, such as a pop-up, covers the element. */
  async reachable(id: number): Promise<boolean> {
    const handle = this.handle(id);
    await handle.scrollIntoViewIfNeeded({ timeout: 1_000 }).catch(() => {});
    return handle.evaluate((node) => {
      const { left, top, width, height } = node.getBoundingClientRect();
      const hit = document.elementFromPoint(left + width / 2, top + height / 2);
      return !!hit && (node.contains(hit) || hit.contains(node) && hit.tagName === "LABEL");
    }).catch(() => false);
  }

  /** Brings an element into view and returns its middle. */
  async centre(id: number): Promise<{ x: number; y: number } | null> {
    const handle = this.handle(id);
    await handle.scrollIntoViewIfNeeded({ timeout: ACTION_TIMEOUT_MS }).catch(() => {});
    const box = await handle.boundingBox();
    return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  private handle(id: number | null): Handle {
    const handle = id === null ? undefined : this.handles[id - 1];
    if (!handle) throw new Error("That element is no longer available");
    return handle;
  }

  private bodyText(): Promise<string> {
    return this.page.evaluate(() => document.body?.innerText ?? "").catch(() => "");
  }

  /** Waits for the page to go quiet, using DOM events instead of a fixed sleep. */
  private async settle() {
    await this.page
      .evaluate(() => new Promise<void>((resolve) => {
        const finish = () => { observer.disconnect(); resolve(); };
        let quiet = setTimeout(finish, 150);
        const observer = new MutationObserver(() => {
          clearTimeout(quiet);
          quiet = setTimeout(finish, 150);
        });
        observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
        setTimeout(finish, 1_500);
      }))
      .catch(() => {}); // A navigation replaced the page, so wait for the new one below.
    await this.page.waitForLoadState("domcontentloaded", { timeout: ACTION_TIMEOUT_MS }).catch(() => {});
  }
}

export const EMPTY: PageElement = {
  role: "textbox", name: "", fieldName: "", inputType: "", autocomplete: "", required: false,
  disabled: false, filled: false, checked: false, group: "", submits: false, searches: false, href: "", options: [],
};

function plain(text: string): string {
  return text.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "").toLowerCase();
}

/** Runs inside the page, so it can't use anything defined outside itself. */
function collectElements({ limit, links }: { limit: number; links: number }): { node: HTMLElement; info: PageElement }[] {
  const SELECTOR =
    "a[href],button,input,select,textarea,summary,[contenteditable=''],[contenteditable='true']," +
    "[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=combobox],[role=menuitem],[role=option]";
  const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const found: { node: HTMLElement; info: PageElement }[] = [];
  let linkCount = 0;

  const nameOf = (el: HTMLElement): string => {
    const root = el.getRootNode() as Document | ShadowRoot;
    const labelledBy = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean)
      .map((id) => root.getElementById(id)?.textContent).join(" ");
    const labels = [...((el as HTMLInputElement).labels ?? [])].map((label) => {
      const copy = label.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("input,select,textarea").forEach((field) => field.remove());
      return copy.textContent;
    }).join(" ");
    const isButtonInput = el instanceof HTMLInputElement && ["submit", "button", "reset"].includes(el.type);
    const isField = el.matches("input,select,textarea");
    return clean(labelledBy) || clean(el.getAttribute("aria-label")) || clean(labels) ||
      (isButtonInput ? clean((el as HTMLInputElement).value) || (el as HTMLInputElement).type : "") ||
      clean(el.getAttribute("placeholder")) || (isField ? "" : clean(el.innerText)) ||
      clean(el.title) || clean(el.querySelector("img")?.alt) || clean(el.getAttribute("name"));
  };

  const isSearch = (form: HTMLFormElement | null | undefined): boolean => {
    if (!form || form.method !== "get") return false;
    const fields = [...form.elements].filter((field) =>
      field.matches("select,textarea,input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset])"));
    return fields.length === 1 && (fields[0]!.matches("[type=search]") || !!form.closest("[role=search]"));
  };

  const roleOf = (el: HTMLElement): string => {
    const explicit = el.getAttribute("role");
    if (explicit) return explicit;
    if (el instanceof HTMLAnchorElement) return "link";
    if (el instanceof HTMLSelectElement) return "combobox";
    if (el instanceof HTMLInputElement) {
      if (el.type === "checkbox" || el.type === "radio") return el.type;
      if (["submit", "button", "reset", "image", "file"].includes(el.type)) return "button";
      return "textbox";
    }
    return el.matches("button,summary") ? "button" : "textbox";
  };

  const walk = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll<HTMLElement>("*")) {
      if (found.length >= limit) return;
      if (el.matches(SELECTOR) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        if (el.matches("a[href]") && ++linkCount > links) continue;
        const field = el as HTMLInputElement;
        const isSelect = el instanceof HTMLSelectElement;
        const toggle = el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type);
        // A click inside a submit button's child still submits, so look at ancestors too.
        const submitter = el.closest<HTMLButtonElement | HTMLInputElement>("button,input");
        found.push({
          node: el,
          info: {
            role: roleOf(el),
            name: nameOf(el),
            fieldName: `${el.getAttribute("name") ?? ""} ${el.id}`,
            inputType: el instanceof HTMLInputElement ? el.type : "",
            autocomplete: el.getAttribute("autocomplete") ?? "",
            required: field.required === true || el.getAttribute("aria-required") === "true",
            disabled: field.disabled === true || el.getAttribute("aria-disabled") === "true",
            filled: !toggle && el.matches("input,select,textarea") && field.value !== "",
            checked: toggle ? field.checked : el.getAttribute("aria-checked") === "true",
            group: toggle ? clean(el.closest("fieldset")?.querySelector("legend")?.textContent) || clean(field.name) : "",
            submits: !!submitter?.form && ["submit", "image"].includes(submitter.type),
            searches: isSearch(submitter?.form),
            href: el instanceof HTMLAnchorElement ? el.href : "",
            options: isSelect ? [...el.options].filter((o) => o.value).slice(0, 40).map((o) => clean(o.label)) : [],
          },
        });
      }
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(document);
  return found;
}
