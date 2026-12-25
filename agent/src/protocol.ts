import type { Approval, Step, TaskResult } from "./agent.ts";
import type { ScriptLine, VideoStage } from "./video.ts";

/** Messages between the local page and the runtime. Change VERSION if a shape changes. */
export const VERSION = 3;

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
  | { type: "receipt-saved"; file: string };
