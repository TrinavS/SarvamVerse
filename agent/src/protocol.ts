import type { Approval, Step, TaskResult } from "./agent.ts";
import type { Answer, KeyPoint } from "./legal/answer.ts";
import type { DocumentProblem, LegalDocument } from "./legal/document.ts";
import type { DocLanguage, FormKind, Values } from "./legal/fields.ts";
import type { ClaimCheck, Line } from "./legal/listen.ts";
import type { Sign } from "./legal/scam.ts";
import type { ScriptLine, VideoStage } from "./video.ts";

/** Messages between the local page and the runtime. Change VERSION if a shape changes. */
export const VERSION = 4;

export const TABS = ["home", "document", "listen", "scam", "draft", "tasks"] as const;
export type Tab = (typeof TABS)[number];

export interface FormState {
  kind: FormKind;
  language: DocLanguage;
  values: Values;
  missing: string[];
  /** What to say next, in the page's language. */
  next: string;
  /** The finished text, once nothing is missing. */
  text: string | null;
}

export type FromUi =
  | { type: "settings"; readBack: boolean; showWindow: boolean; site: string; language: string }
  /** replyTo is the question being answered, or null to start a new task. */
  | { type: "audio"; data: string; replyTo: number | null }
  | { type: "text"; text: string; replyTo: number | null }
  | { type: "approve"; id: number; yes: boolean }
  /** Edited sentences for the video. Null for yes means the user is still typing. */
  | { type: "script"; id: number; sentences: string[]; yes: boolean | null }
  /** Show the finished video in the file manager. */
  | { type: "show-video" }
  /** Save the last approved form and open it in the text editor. */
  | { type: "receipt" }
  /** The tab decides what the user's words are for. */
  | { type: "tab"; tab: Tab }
  | { type: "forget-document" }
  /** Sound follows as binary messages. */
  | { type: "live-start" }
  | { type: "live-stop"; speak: boolean }
  | { type: "form-start"; form: FormKind; language: DocLanguage }
  | { type: "form-language"; language: DocLanguage }
  | { type: "form-set"; key: string; value: string }
  | { type: "form-save"; text: string }
  | { type: "form-close" }
  | { type: "show-saved" }
  | { type: "cancel" };

export interface Stats {
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  sarvamMs: number;
}

export type ToUi =
  | { type: "ready"; version: number; site: string }
  /** The agent moved to a desktop app, so there is no website picture. */
  | { type: "view-closed" }
  | { type: "transcript"; text: string; language: string }
  | { type: "started"; site: string }
  | ({ type: "step" } & Step)
  /** A JPEG of the website, for this screen only. */
  | { type: "view"; image: string }
  | ({ type: "approval"; id: number } & Approval)
  | { type: "question"; id: number; text: string }
  | { type: "script"; id: number; lines: ScriptLine[] }
  | { type: "stage"; stage: VideoStage }
  /** The pending approval or question was answered. */
  | { type: "answered"; id: number }
  | { type: "speech"; audio: string }
  | { type: "notice"; text: string }
  | ({ type: "stats" } & Stats)
  | { type: "result"; status: TaskResult["status"]; summary: string; receipt: boolean; video: string | null }
  | { type: "receipt-saved"; file: string }
  /** The user's words opened another tab. */
  | { type: "tab"; tab: Tab }
  | { type: "thinking" }
  | { type: "document"; document: LegalDocument | null }
  | { type: "document-problem"; problem: DocumentProblem }
  | { type: "points"; points: KeyPoint[] }
  | ({ type: "answer"; question: string } & Answer)
  | { type: "live"; state: "starting" | "on" | "off" }
  | { type: "live-partial"; text: string }
  | { type: "live-line"; line: Line }
  /** Null means these lines could not be checked. */
  | { type: "live-checks"; lines: number[]; checks: ClaimCheck[] | null }
  | { type: "live-summary"; text: string }
  | { type: "live-error"; text: string }
  | { type: "scam"; level: "none" | "watch" | "alert"; signs: Sign[] }
  | { type: "form"; form: FormState | null }
  | { type: "saved"; files: string[] };
