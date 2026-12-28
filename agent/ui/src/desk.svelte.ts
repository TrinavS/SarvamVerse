import type { FormState, ProblemState, SavedFile, Tab, ToUi } from "../../src/protocol.ts";
import type { Comparison } from "../../src/legal/compare.ts";
import type { Contact } from "../../src/legal/contact.ts";
import type { Judgment } from "../../src/legal/judgments.ts";
import type { ProtectionResult } from "../../src/legal/protections.ts";
import type { KeyPoint } from "../../src/legal/answer.ts";
import type { LegalDocument } from "../../src/legal/document.ts";
import type { CaseState } from "../../src/legal/casefile.ts";
import type { Deadline } from "../../src/legal/deadlines.ts";
import type { NoticeCheck } from "../../src/legal/notice.ts";
import type { TrapResult } from "../../src/legal/traps.ts";
import type { ClaimCheck, Line } from "../../src/legal/listen.ts";

type Of<T extends ToUi["type"]> = Extract<ToUi, { type: T }>;
export interface HeardLine extends Line {
  state: "waiting" | "checked" | "failed" | "plain";
  checks: ClaimCheck[];
}

/** Undefined was not asked for, "busy" is on its way, and null failed. */
export type Result<T> = T | "busy" | null | undefined;

/** What the legal screens show. The server owns the real state. */
export class Desk {
  tab = $state<Tab>("home");
  /** True when the app runs on the user's own desktop, so folders can be opened. */
  desktop = $state(false);
  thinking = $state(false);
  document = $state<LegalDocument | null>(null);
  problem = $state<Of<"document-problem">["problem"] | null>(null);
  /** Null while they are being prepared. */
  points = $state<KeyPoint[] | null>(null);
  answers = $state<Of<"answer">[]>([]);
  live = $state<Of<"live">["state"]>("off");
  partial = $state("");
  lines = $state<HeardLine[]>([]);
  summary = $state("");
  liveError = $state("");
  scam = $state<Of<"scam"> | null>(null);
  /** The full-screen warning was closed by the user. */
  dismissed = $state(false);
  form = $state<FormState | null>(null);
  files = $state<SavedFile[]>([]);
  traps = $state<Result<TrapResult>>();
  deadlines = $state<Record<"document" | "notice", Result<Deadline[]>>>({ document: undefined, notice: undefined });
  /** Dates that could not be explained. */
  unread = $state({ document: 0, notice: 0 });
  /** The calendar file, once it is saved. */
  reminders = $state<SavedFile[]>([]);
  findings = $state<ClaimCheck[]>([]);
  notice = $state<string | null>(null);
  noticeCheck = $state<Result<NoticeCheck>>();
  case = $state<CaseState | null>(null);
  caseState = $state<"idle" | "busy" | "failed" | "saving">("idle");
  caseFiles = $state<SavedFile[]>([]);

  protections = $state<Result<ProtectionResult>>();
  comparison = $state<Comparison | null>();
  law = $state<Of<"law"> | null>(null);
  judgments = $state<Result<Judgment[]>>();
  /** Not "problem", which is a problem with the uploaded file. */
  problem_ = $state<ProblemState | null>(null);
  problemFailed = $state(false);
  problemFiles = $state<SavedFile[]>([]);
  contact = $state<Contact | null>(null);

  receive(message: ToUi): void {
    switch (message.type) {
      case "ready": this.desktop = message.desktop; break;
      case "tab": this.tab = message.tab; break;
      case "thinking": this.thinking = true; break;
      case "document":
        this.document = message.document;
        this.problem = this.points = null;
        this.answers = [];
        this.traps = this.deadlines.document = this.protections = undefined;
        this.comparison = undefined;
        this.findings = this.reminders = [];
        break;
      case "document-problem": this.problem = message.problem; break;
      case "points": this.points = message.points; break;
      case "answer": this.thinking = false; this.answers.unshift(message); break;
      case "live":
        this.live = message.state;
        this.partial = "";
        if (message.state === "starting") {
          this.lines = [];
          this.findings = [];
          this.summary = this.liveError = "";
          this.scam = null;
          this.dismissed = false;
        }
        break;
      case "live-partial": this.partial = message.text; break;
      case "live-line":
        this.partial = "";
        this.lines.push({ ...message.line, state: this.document ? "waiting" : "plain", checks: [] });
        break;
      case "live-checks":
        for (const line of this.lines) {
          if (!message.lines.includes(line.id)) continue;
          line.state = message.checks ? "checked" : "failed";
          line.checks = message.checks?.filter((check) => check.line === line.id) ?? [];
        }
        break;
      case "live-summary": this.summary = message.text; break;
      case "live-error": this.liveError = message.text; break;
      case "scam": this.thinking = false; this.scam = message; this.dismissed = false; break;
      case "form":
        this.thinking = false;
        if (this.form?.kind !== message.form?.kind) this.files = [];
        this.form = message.form;
        break;
      case "saved":
        if (message.what === "form") this.files = message.files;
        else if (message.what === "reminders") this.reminders = message.files;
        else if (message.what === "problem") this.problemFiles = message.files;
        else { this.caseFiles = message.files; this.caseState = "idle"; }
        break;
      case "traps": this.traps = message.result; break;
      case "protections": this.protections = message.result; break;
      case "comparison": this.comparison = message.result; break;
      case "law": this.thinking = false; this.law = message; this.judgments = undefined; break;
      case "judgments": this.judgments = message.results; break;
      case "problem": this.thinking = this.problemFailed = false; this.problem_ = message.state; this.problemFiles = []; break;
      case "problem-failed": this.thinking = false; this.problemFailed = true; break;
      case "contact": this.contact = message.contact; break;
      case "deadlines": this.deadlines[message.of] = message.deadlines; this.unread[message.of] = message.unread ?? this.unread[message.of]; break;
      case "findings": this.findings = message.findings; break;
      case "notice-open":
        this.notice = message.name;
        this.noticeCheck = this.deadlines.notice = message.name === null ? undefined : "busy";
        this.reminders = [];
        break;
      case "notice-check": this.noticeCheck = message.check; break;
      case "case":
        this.case = message.state;
        this.thinking = false;
        this.caseState = "idle";
        this.caseFiles = [];
        break;
      case "case-failed": this.caseState = "failed"; break;
      case "notice": case "result": case "started":
        this.thinking = false;
        if (this.caseState === "saving") this.caseState = "failed";
    }
  }
}
