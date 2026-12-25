import type { Action } from "./actions.ts";
import type { FormValue, Outcome, Snapshot } from "./browser.ts";

/** Something the agent can look at and act on: a website or a desktop app. */
export interface Surface {
  /** Shown to the user when asking for approval. */
  readonly location: string;
  readonly allowedHosts: ReadonlySet<string>;
  snapshot(fullText?: boolean): Promise<Snapshot>;
  /** Changes when the controls change, so an old plan isn't used on a new screen. */
  fingerprint(): Promise<string>;
  formValues(id: number): Promise<FormValue[]>;
  execute(action: Action, options?: { approved?: boolean }): Promise<Outcome>;
  takeNotices(): string[];
}

/** The fixed list of websites and apps that the agent may switch to. */
export interface Places {
  readonly names: readonly string[];
  /** Returns null for apps that are only opened, not controlled. */
  open(name: string): Promise<Surface | null>;
}
