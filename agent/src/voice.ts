import type { Approval, Step, UserLink } from "./agent.ts";
import { phrase, phraseLanguage } from "./phrases.ts";
import { redact, type Profile } from "./profile.ts";
import type { ToUi } from "./protocol.ts";
import type { ScriptLine } from "./video.ts";
import { parseReply } from "./safety.ts";

type Pending =
  | { id: number; kind: "approval"; resolve: (approved: boolean) => void }
  | { id: number; kind: "question"; resolve: (answer: string) => void }
  | { id: number; kind: "script"; sentences: string[]; resolve: (sentences: string[] | null) => void };

export interface VoiceOptions {
  language: string;
  profile: Profile;
  send(message: ToUi): void;
  /** Must not throw. Losing the voice should not stop the task. */
  say(text: string, language: string): void;
  /** Refreshes the picture of the website. */
  look(): void;
  /** Whether saved details may be spoken, which sends them to Sarvam. */
  readBack(): boolean;
}

let nextId = 1;

/** Connects one task to the user, by voice, typing or buttons. */
export class VoiceLink implements UserLink {
  private pending: Pending | null = null;
  private readonly options: VoiceOptions;

  constructor(options: VoiceOptions) {
    this.options = options;
  }

  get pendingId(): number | null {
    return this.pending?.id ?? null;
  }

  approve(request: Approval): Promise<boolean> {
    const { language, readBack, say, send } = this.options;
    const id = nextId++;
    const text = (key: "check" | "checkScreen" | "proceed") => phrase(language, key);
    return new Promise((resolve) => {
      this.pending = { id, kind: "approval", resolve };
      send({ type: "approval", id, ...request });
      this.options.look();
      const details = request.values.filter(({ value }) => value)
        .map(({ label, value }) => `${label}: ${spellNumbers(value)}.`).join(" ");
      say(
        readBack() && details
          ? `${text("check")} ${details} ${text("proceed")}`
          : `${text("checkScreen")} ${text("proceed")}`,
        phraseLanguage(language),
      );
    });
  }

  ask(question: string): Promise<string> {
    const id = nextId++;
    return new Promise((resolve) => {
      this.pending = { id, kind: "question", resolve };
      this.options.send({ type: "question", id, text: question });
      this.speakSafely(question, "seeQuestion");
    });
  }

  /** Shows a video script to check. A spoken yes accepts it with any changes typed so far. */
  review(lines: ScriptLine[]): Promise<string[] | null> {
    const { language, say, send } = this.options;
    const id = nextId++;
    return new Promise((resolve) => {
      this.pending = { id, kind: "script", sentences: lines.map((line) => line.say), resolve };
      send({ type: "script", id, lines });
      say(`${phrase(language, "scriptReady")} ${phrase(language, "proceed")}`, phraseLanguage(language));
    });
  }

  editScript(id: number, sentences: string[], yes: boolean | null): void {
    const pending = this.pending;
    if (pending?.id !== id || pending.kind !== "script" || sentences.length !== pending.sentences.length) return;
    pending.sentences = sentences;
    if (yes !== null) this.settle(() => pending.resolve(yes ? sentences : null));
  }

  onStep(step: Step): void {
    this.options.send({ type: "step", ...step });
    this.options.look();
  }

  /** A spoken or typed reply. Replies meant for an earlier question are ignored. */
  reply(id: number, text: string): void {
    const pending = this.pending;
    if (pending?.id !== id) return;
    if (pending.kind === "question") {
      if (text.trim()) this.settle(() => pending.resolve(text));
      return;
    }
    const answer = parseReply(text);
    if (answer === "unclear") {
      const again = phrase(this.options.language, "unclear");
      this.options.send({ type: "notice", text: again });
      this.options.say(again, phraseLanguage(this.options.language));
      return;
    }
    const yes = answer === "yes";
    if (pending.kind === "script") this.settle(() => pending.resolve(yes ? pending.sentences : null));
    else this.settle(() => pending.resolve(yes));
  }

  press(id: number, yes: boolean): void {
    const pending = this.pending;
    if (pending?.id === id && pending.kind === "approval") this.settle(() => pending.resolve(yes));
  }

  /** Speaks model-written text, unless it holds saved details the user wants kept local. */
  speakSafely(text: string, instead: "seeQuestion" | "done"): void {
    const { language, profile, readBack, say } = this.options;
    if (readBack() || redact(text, profile) === text) say(text, language);
    else say(phrase(language, instead), phraseLanguage(language));
  }

  private settle(resolve: () => void) {
    const id = this.pending!.id;
    this.pending = null;
    this.options.send({ type: "answered", id });
    resolve();
  }
}

/** Reads phone numbers and PIN codes digit by digit instead of as millions. */
function spellNumbers(text: string): string {
  return text.replace(/\d{5,}/g, (digits) => [...digits].join(" "));
}
