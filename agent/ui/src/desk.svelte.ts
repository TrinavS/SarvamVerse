import type { FormState, Tab, ToUi } from "../../src/protocol.ts";
import type { KeyPoint } from "../../src/legal/answer.ts";
import type { LegalDocument } from "../../src/legal/document.ts";
import type { ClaimCheck, Line } from "../../src/legal/listen.ts";

type Of<T extends ToUi["type"]> = Extract<ToUi, { type: T }>;
export interface HeardLine extends Line {
  state: "waiting" | "checked" | "failed" | "plain";
  checks: ClaimCheck[];
}

/** What the legal screens show. The server owns the real state. */
export class Desk {
  tab = $state<Tab>("home");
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
  files = $state<string[]>([]);

  receive(message: ToUi): void {
    switch (message.type) {
      case "tab": this.tab = message.tab; break;
      case "thinking": this.thinking = true; break;
      case "document":
        this.document = message.document;
        this.problem = this.points = null;
        this.answers = [];
        break;
      case "document-problem": this.problem = message.problem; break;
      case "points": this.points = message.points; break;
      case "answer": this.thinking = false; this.answers.unshift(message); break;
      case "live":
        this.live = message.state;
        this.partial = "";
        if (message.state === "starting") {
          this.lines = [];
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
      case "saved": this.files = message.files; break;
      case "notice": case "result": case "started": this.thinking = false;
    }
  }
}
