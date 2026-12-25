import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import type { Action } from "./actions.ts";
import { EMPTY, type FormValue, type Outcome, type PageElement, type Snapshot } from "./browser.ts";
import type { Surface } from "./surface.ts";

const HELPER = fileURLToPath(new URL("../desktop/helper.py", import.meta.url));
const NOTES_DIR = join(homedir(), "Documents", "SarvamVerse notes");
const REPLY_TIMEOUT_MS = 15_000;

export interface Control {
  role: string;
  name: string;
  text: string | null;
  press: boolean;
  enabled: boolean;
  checked: boolean;
}

/** What the desktop can do. Tests replace this, so they never touch real apps. */
export interface Desktop {
  open(app: ControlledApp): Promise<void>;
  read(app: ControlledApp): Promise<Control[]>;
  press(app: ControlledApp, names: string[]): Promise<void>;
  /** Opens a program without controlling it. */
  launch(command: string, args: string[]): Promise<void>;
  close(): void;
}
export type ControlledApp = "calculator" | "clocks";

/** Talks to the Python helper, which is started the first time an app is used. */
export class GnomeDesktop implements Desktop {
  private child: ChildProcess | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, (reply: Record<string, unknown>) => void>();

  async open(app: ControlledApp): Promise<void> {
    await this.request({ command: "open", app });
  }

  async read(app: ControlledApp): Promise<Control[]> {
    const { controls } = await this.request({ command: "read", app });
    if (!Array.isArray(controls)) throw new Error("The desktop helper sent an invalid reply");
    return controls as Control[];
  }

  async press(app: ControlledApp, names: string[]): Promise<void> {
    await this.request({ command: "press", app, names });
  }

  launch(command: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const program = spawn(command, args, { detached: true, stdio: "ignore" });
      program.once("spawn", () => { program.unref(); resolve(); });
      program.once("error", () => reject(new Error(`${command} is not installed`)));
    });
  }

  close(): void {
    this.child?.stdin?.end();
    this.child = null;
  }

  private request(body: object): Promise<Record<string, unknown>> {
    const child = (this.child ??= this.start());
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish({ ok: false, error: "The desktop helper did not answer" }), REPLY_TIMEOUT_MS);
      const finish = (reply: Record<string, unknown>) => {
        clearTimeout(timer);
        this.waiting.delete(id);
        if (reply.ok === true) resolve(reply);
        else reject(new Error(String(reply.error)));
      };
      this.waiting.set(id, finish);
      child.stdin!.write(`${JSON.stringify({ id, ...body })}\n`);
    });
  }

  private start(): ChildProcess {
    const child = spawn("/usr/bin/python3", ["-I", HELPER], { stdio: ["pipe", "pipe", "ignore"] });
    const fail = () => {
      if (this.child === child) this.child = null;
      for (const finish of [...this.waiting.values()]) finish({ ok: false, error: "Desktop control isn't available" });
    };
    child.once("error", fail);
    child.once("exit", fail);
    child.stdin.on("error", () => {}); // The exit handler reports this.
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const reply = JSON.parse(line) as Record<string, unknown>;
        this.waiting.get(Number(reply.id))?.(reply);
      } catch {
        child.kill();
      }
    });
    return child;
  }
}

const element = (over: Partial<PageElement>): PageElement => ({ ...EMPTY, trusted: true, ...over });

abstract class AppSurface implements Surface {
  abstract readonly location: string;
  // Empty, so an app can never be used to reach a website.
  readonly allowedHosts: ReadonlySet<string> = new Set();
  abstract snapshot(): Promise<Snapshot>;
  protected abstract act(action: Action): Promise<Outcome>;
  abstract fingerprint(): Promise<string>;

  async execute(action: Action): Promise<Outcome> {
    try {
      return await this.act(action);
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async formValues(): Promise<FormValue[]> {
    return [];
  }

  takeNotices(): string[] {
    return [];
  }
}

/** Shown to the model as one box, so a long sum takes one step instead of one per key. */
export class Calculator extends AppSurface {
  readonly location = "Calculator";
  private readonly desktop: Desktop;
  private runs = 0;

  constructor(desktop: Desktop) {
    super();
    this.desktop = desktop;
  }

  async snapshot(): Promise<Snapshot> {
    return {
      url: "app://calculator", title: "Calculator",
      text: this.runs ? `Result: ${await this.display()}` : "Ready",
      elements: [element({ role: "textbox", name: "Calculation, such as 12*8+5", fieldName: "calculation" })],
    };
  }

  async fingerprint(): Promise<string> {
    return `calculator ${this.runs}`;
  }

  protected async act(action: Action): Promise<Outcome> {
    if (action.type !== "fill" || action.id !== 1) return { ok: false, detail: "only fill works in the calculator" };
    const keys = calculatorKeys(action.value ?? "");
    if (!keys) return { ok: false, detail: "use only numbers and + - * / . %, up to 30 characters" };
    await this.desktop.press("calculator", ["C", ...keys]);
    // Never trust a result until the sum on screen is the one that was asked for.
    const shown = calculatorKeys(await this.display())?.join("");
    if (shown !== keys.join("")) return { ok: false, detail: "the calculator did not take the sum correctly" };
    await this.desktop.press("calculator", ["="]);
    this.runs++;
    // Solving runs in the background, so wait for the sum to be replaced by its answer.
    for (let i = 0; i < 10; i++) {
      const result = await this.display();
      if (keys.every((key) => /[\d.]/.test(key)) || calculatorKeys(result)?.join("") !== keys.join("")) {
        return { ok: true, detail: `the result is ${result}` };
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return { ok: false, detail: "the calculator could not work this out" };
  }

  /** Reads only the current line. Past calculations belong to the user and are never used. */
  private async display(): Promise<string> {
    const line = (await this.desktop.read("calculator")).find(({ role, text }) => role === "text" && text?.trim());
    return line?.text?.replace(/[\u200e\u200f]/g, "").trim() ?? "not shown";
  }
}

export function calculatorKeys(text: string): string[] | null {
  // Commas are only digit grouping, as in 1,25,000.
  const sum = text.replace(/[\s,]/g, "").replace(/=$/, "").replace(/[*xX]/g, "×").replace(/\//g, "÷").replace(/[-–]/g, "−");
  return /^[\d.+−×÷%]{1,30}$/.test(sum) && /\d/.test(sum) ? [...sum] : null;
}

/** Always writes a new file, so it can't change anything the user already wrote. */
export class Notes extends AppSurface {
  readonly location = "Text Editor";
  private readonly desktop: Desktop;
  private readonly folder: string;
  private written = 0;

  constructor(desktop: Desktop, folder = NOTES_DIR) {
    super();
    this.desktop = desktop;
    this.folder = folder;
  }

  async snapshot(): Promise<Snapshot> {
    return {
      url: "app://notes", title: "New note",
      text: this.written ? "The note is saved and open on the screen." : "Empty note",
      elements: [element({ role: "textbox", name: "Whole note text", fieldName: "note", filled: this.written > 0 })],
    };
  }

  async fingerprint(): Promise<string> {
    return "notes";
  }

  protected async act(action: Action): Promise<Outcome> {
    if (this.written) return { ok: false, detail: "the note is already saved" };
    if (action.type !== "fill" || action.id !== 1 || !action.value?.trim()) {
      return { ok: false, detail: "fill the note with its whole text" };
    }
    await mkdir(this.folder, { recursive: true });
    const file = join(this.folder, `note-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
    await writeFile(file, `${action.value.trim()}\n`, { flag: "wx", mode: 0o600 });
    await this.desktop.launch("gnome-text-editor", ["--new-window", file]);
    this.written++;
    return { ok: true, detail: "saved and opened", final: true };
  }
}

const CLOCK_BUTTONS = /^(world|alarms?|stopwatch|timer|start|pause|resume|lap|\d+ ?(m|min|minutes?|h|hours?))$/i;

export class Clocks extends AppSurface {
  readonly location = "Clocks";
  private readonly desktop: Desktop;
  private names: string[] = [];

  constructor(desktop: Desktop) {
    super();
    this.desktop = desktop;
  }

  async snapshot(): Promise<Snapshot> {
    const controls = await this.desktop.read("clocks");
    // Two buttons with one name can't be told apart, so neither is offered.
    const count = (name: string) => controls.filter((other) => other.press && other.name === name).length;
    const buttons = controls.filter(({ press, name }) => press && name && count(name) === 1);
    this.names = buttons.map(({ name }) => name);
    // Times only: this app also shows the user's location.
    const labels = controls.map(({ press, text }) => (press ? "" : (text ?? "").replace(/[\u200e\u200f\s]/g, "")))
      .filter((text) => /^\d[\d:∶.]*$/.test(text));
    return {
      url: "app://clocks", title: "Clocks", text: [...new Set(labels)].join("\n").slice(0, 800),
      elements: buttons.map(({ name, enabled, checked }) =>
        element({ role: "button", name, fieldName: name, disabled: !enabled, checked, trusted: CLOCK_BUTTONS.test(name) })),
    };
  }

  /** Button names only, because the clock's own text changes every second. */
  async fingerprint(): Promise<string> {
    const controls = await this.desktop.read("clocks");
    return controls.filter(({ press }) => press).map(({ name }) => name).join("\n");
  }

  protected async act(action: Action): Promise<Outcome> {
    const name = this.names[(action.id ?? 0) - 1];
    if (action.type !== "click" || !name) return { ok: false, detail: "only buttons work in this app" };
    await this.desktop.press("clocks", [name]);
    // Tell the model what changed, or it can't know that the press worked.
    const now = (await this.snapshot()).elements.map((button) => button.name).filter((other) => CLOCK_BUTTONS.test(other));
    return { ok: true, detail: `pressed, the buttons are now ${now.join(", ")}` };
  }
}
