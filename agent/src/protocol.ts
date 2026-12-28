import type { Approval, Step, TaskResult } from "./agent.ts";
import type { Answer, KeyPoint } from "./legal/answer.ts";
import type { Comparison } from "./legal/compare.ts";
import type { Contact } from "./legal/contact.ts";
import type { Judgment } from "./legal/judgments.ts";
import type { ProtectionResult } from "./legal/protections.ts";
import type { LawAnswer, LawSection } from "./legal/research.ts";
import type { Category, Facts, Plan } from "./legal/routes.ts";
import type { CaseEvent, CaseState } from "./legal/casefile.ts";
import type { Deadline } from "./legal/deadlines.ts";
import type { DocumentProblem, LegalDocument } from "./legal/document.ts";
import type { DocLanguage, FormKind, StartKind, Values } from "./legal/fields.ts";
import type { ClaimCheck, Line } from "./legal/listen.ts";
import type { NoticeCheck } from "./legal/notice.ts";
import type { Sign } from "./legal/scam.ts";
import type { TrapResult } from "./legal/traps.ts";
import type { Review, VideoStage } from "./video.ts";

/** Messages between the local page and the runtime. Change VERSION if a shape changes. */
export const VERSION = 9;

/** A generated file the visitor can download from their own session. */
export interface SavedFile {
  id: string;
  name: string;
}

export const TABS = ["home", "problem", "law", "document", "listen", "scam", "draft", "tasks"] as const;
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

export interface ProblemState {
  story: string;
  facts: Facts;
  plan: Plan;
  /** The official words of the sections that matter. */
  law: LawSection[];
}

export type FromUi =
  | { type: "settings"; readBack: boolean; showWindow: boolean; site: string; language: string; notes: string }
  /** replyTo is the question being answered, or null to start a new task. */
  | { type: "audio"; data: string; replyTo: number | null }
  | { type: "text"; text: string; replyTo: number | null }
  | { type: "approve"; id: number; yes: boolean }
  /** Edited sentences for the video. Null for yes means the user is still typing. */
  | { type: "script"; id: number; sentences: string[]; labels: string[]; yes: boolean | null }
  /** Kept for older pages; has no desktop effect. */
  | { type: "show-video" }
  /** Save the last approved receipt as a downloadable file. */
  | { type: "receipt" }
  /** The tab decides what the user's words are for. */
  | { type: "tab"; tab: Tab }
  | { type: "forget-document" }
  /** Sound follows as binary messages. */
  | { type: "live-start" }
  | { type: "live-stop"; speak: boolean }
  | { type: "form-start"; form: StartKind; language: DocLanguage }
  | { type: "form-language"; language: DocLanguage }
  | { type: "form-set"; key: string; value: string }
  | { type: "form-save"; text: string }
  | { type: "form-close" }
  | { type: "show-saved" }
  | { type: "find-traps" }
  | { type: "find-protections" }
  | { type: "find-judgments" }
  /** The person's corrections to what was read from their story. */
  | { type: "problem-set"; category: Category; party: string; amount: number; date: string }
  | { type: "problem-draft" }
  | { type: "problem-reminders" }
  | { type: "problem-case" }
  | { type: "problem-clear" }
  | { type: "contact-save"; name: string; phone: string }
  | { type: "find-deadlines" }
  | { type: "deadline-date"; of: "document" | "notice"; id: number; date: string }
  | { type: "save-deadlines"; of: "document" | "notice" }
  /** The findings to put in a letter, by position. */
  | { type: "confirm-start"; picks: number[]; language: DocLanguage }
  | { type: "forget-notice" }
  | { type: "case-open" }
  | { type: "case-close" }
  | { type: "case-remove"; id: number }
  | { type: "case-build"; story: string }
  | { type: "case-save"; name: string; story: string; events: CaseEvent[]; language: DocLanguage }
  | { type: "cancel" };

export interface Stats {
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  sarvamMs: number;
}

export type ToUi =
  | { type: "ready"; version: number; site: string; desktop: boolean; shared: boolean }
  /** The agent moved to a desktop app, so there is no website picture. */
  | { type: "view-closed" }
  | { type: "transcript"; text: string; language: string }
  | { type: "started"; site: string }
  | ({ type: "step" } & Step)
  /** A JPEG of the website, for this screen only. */
  | { type: "view"; image: string }
  | ({ type: "approval"; id: number } & Approval)
  | { type: "question"; id: number; text: string }
  | ({ type: "script"; id: number } & Review)
  | { type: "stage"; stage: VideoStage }
  /** The pending approval or question was answered. */
  | { type: "answered"; id: number }
  | { type: "speech"; audio: string }
  | { type: "notice"; text: string }
  | ({ type: "stats" } & Stats)
  | { type: "result"; status: TaskResult["status"]; summary: string; receipt: boolean; video: SavedFile | null }
  | { type: "receipt-saved"; file: SavedFile }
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
  | { type: "saved"; what: "form" | "reminders" | "case" | "problem"; files: SavedFile[] }
  /** Null means the check failed. */
  | { type: "traps"; result: TrapResult | null }
  /** Null means the check failed. */
  | { type: "protections"; result: ProtectionResult | null }
  | { type: "comparison"; result: Comparison | null }
  /** Null means Sarvam did not reply. */
  | { type: "law"; question: string; answer: LawAnswer | null; judgmentsReady: boolean }
  | { type: "judgments"; results: Judgment[] | null }
  | { type: "problem"; state: ProblemState | null }
  | { type: "problem-failed" }
  | { type: "contact"; contact: Contact | null }
  | { type: "deadlines"; of: "document" | "notice"; deadlines: Deadline[] | null; /** Dates that weren't explained, or null if that hasn't changed. */ unread: number | null }
  | { type: "findings"; findings: ClaimCheck[] }
  | { type: "notice-open"; name: string | null }
  | { type: "notice-check"; check: NoticeCheck | null }
  | { type: "case"; state: CaseState | null }
  | { type: "case-failed" };
