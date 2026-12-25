import type { Desktop } from "../desktop.ts";
import { phraseLanguage } from "../phrases.ts";
import type { Tab, ToUi } from "../protocol.ts";
import type { RouteKind } from "../request.ts";
import { sarvamRouter } from "../request.ts";
import type { SarvamClient } from "../sarvam.ts";
import { askDocument, keyPoints } from "./answer.ts";
import { DocumentError, Masker, readDocument, type LegalDocument } from "./document.ts";
import { draftText, extractValues } from "./draft.ts";
import { cleanValue, FORMS, missingFields, type DocLanguage, type FormKind, type Values } from "./fields.ts";
import { saveDocument } from "./files.ts";
import { GUIDANCE } from "./guidance.ts";
import { checkClaims, LiveTranscript, type ClaimCheck, type Line } from "./listen.ts";
import { findSigns, judgeScam, looksLikeScam, SIGNS, type Sign } from "./scam.ts";

const MAX_LIVE_MS = 30 * 60_000;
/** Lines heard before the scam check runs even without a warning sign, for wording or languages the rules don't know. */
const QUIET_LINES = 8;
/** Lines kept for the scam check. A scam builds up over several sentences. */
const RECENT_LINES = 14;

export interface DeskOptions {
  client: SarvamClient;
  apiKey: string;
  liveUrl?: string;
  folder?: string;
  desktop: Desktop;
  send(message: ToUi): void;
  say(text: string, language: string): void;
  /** The language of the page. */
  language(): string;
}

interface Live {
  transcript: LiveTranscript;
  cancel: AbortController;
  lines: Line[];
  /** The next line to compare with the document. */
  checked: number;
  comparing: Promise<void> | null;
  judging: Promise<void> | null;
  judgedAt: number;
  signs: Set<Sign>;
  alerted: boolean;
  findings: ClaimCheck[];
  /** How many lines could not be compared with the document. */
  unchecked: number;
  timer: NodeJS.Timeout;
}

const SAY = {
  "hi-IN": {
    notFound: "इस दस्तावेज़ में इसका जवाब नहीं मिला।", noDocument: "पहले अपना दस्तावेज़ जोड़िए।", tell: "बताइए:",
    ready: "सारी ज़रूरी जानकारी मिल गई। स्क्रीन पर पढ़कर जाँच लीजिए।", noAnswer: "यह जानकारी समझ नहीं आई।",
    different: (n: number) => `${n} बातें दस्तावेज़ से अलग थीं।`, missing: (n: number) => `${n} वादे दस्तावेज़ में नहीं हैं।`,
    unchecked: (n: number) => `${n} बातों का मिलान नहीं हो पाया।`,
    clean: "कोई अलग बात नहीं मिली। साइन करने से पहले दस्तावेज़ खुद भी पढ़िए।",
  },
  "ta-IN": {
    notFound: "இந்த ஆவணத்தில் இதற்கான பதில் கிடைக்கவில்லை.", noDocument: "முதலில் உங்கள் ஆவணத்தைச் சேர்க்கவும்.", tell: "சொல்லுங்கள்:",
    ready: "தேவையான விவரங்கள் கிடைத்துவிட்டன. திரையில் படித்துச் சரிபாருங்கள்.", noAnswer: "இந்த விவரம் புரியவில்லை.",
    different: (n: number) => `${n} விஷயங்கள் ஆவணத்திலிருந்து வேறுபட்டன.`, missing: (n: number) => `${n} வாக்குறுதிகள் ஆவணத்தில் இல்லை.`,
    unchecked: (n: number) => `${n} விஷயங்களை ஒப்பிட முடியவில்லை.`,
    clean: "வேறுபாடு எதுவும் கிடைக்கவில்லை. கையெழுத்திடும் முன் ஆவணத்தை நீங்களும் படியுங்கள்.",
  },
  "en-IN": {
    notFound: "I couldn't find the answer in this document.", noDocument: "Add your document first.", tell: "Please tell me:",
    ready: "I have everything I need. Please read it on the screen and check it.", noAnswer: "I didn't catch that detail.",
    different: (n: number) => `${n} ${n === 1 ? "thing was" : "things were"} different from the document.`,
    missing: (n: number) => `${n} ${n === 1 ? "promise is" : "promises are"} not in the document.`,
    unchecked: (n: number) => `${n} ${n === 1 ? "thing" : "things"} couldn't be checked.`,
    clean: "No differences were found. Read the document yourself before signing.",
  },
};

/** Everything about documents, listening, scams and drafts for one open page. Kept in memory only. */
export class LegalDesk {
  private readonly options: DeskOptions;
  private readonly route: ReturnType<typeof sarvamRouter>;
  private masker = new Masker();
  private document: LegalDocument | null = null;
  private earlier: { question: string; answer: string }[] = [];
  private reading: AbortController | null = null;
  private thinking = new AbortController();
  private live: Live | null = null;
  private form: { kind: FormKind; values: Values; language: DocLanguage } | null = null;
  private saved: string | null = null;

  constructor(options: DeskOptions) {
    this.options = options;
    this.route = sarvamRouter(options.client);
  }

  private get words() { return SAY[phraseLanguage(this.options.language())]; }

  /** Speech or typing on any tab but Other tasks. Returns the words if they are a job for the browser agent. */
  async hear(tab: Tab, text: string, language: string): Promise<string | null> {
    const { signal } = this.restart();
    if (this.form && this.tabOf(this.form.kind) === tab) await this.fillForm(text, signal);
    else if (tab === "document" || tab === "listen") await this.answer(text, language, signal);
    else if (tab === "scam") await this.describeCall(text, signal);
    else {
      const kind = await this.route(text, signal);
      if (kind === "other") return text;
      await this.go(kind, text, language, signal);
    }
    return null;
  }

  stop(): void {
    this.thinking.abort();
    this.reading?.abort();
  }

  async close(): Promise<void> {
    this.stop();
    await this.stopLive(false);
    this.forget();
  }

  async open(data: Buffer, name: string, allowUpload: boolean): Promise<void> {
    this.reading?.abort();
    const reading = (this.reading = new AbortController());
    const { client, send } = this.options;
    try {
      const document = await readDocument(data, name, { client, allowUpload, signal: reading.signal });
      reading.signal.throwIfAborted();
      await this.stopLive(false);
      this.masker = new Masker();
      this.document = document;
      this.earlier = [];
      send({ type: "document", document });
      // The document can be used at once. The key points follow when they are ready.
      keyPoints(client, document, this.masker, this.options.language(), reading.signal).then(
        (points) => { if (this.document === document) send({ type: "points", points }); },
        () => { if (this.document === document) send({ type: "points", points: [] }); },
      );
    } catch (error) {
      if (reading.signal.aborted) return;
      if (!(error instanceof DocumentError)) throw error;
      send({ type: "document-problem", problem: error.problem });
    }
  }

  forget(): void {
    this.reading?.abort();
    this.document = null;
    this.earlier = [];
    this.masker = new Masker();
    this.options.send({ type: "document", document: null });
  }

  private restart(): AbortController {
    this.thinking.abort();
    return (this.thinking = new AbortController());
  }

  private tabOf(kind: FormKind): Tab { return kind === "report" ? "scam" : "draft"; }

  private async go(kind: Exclude<RouteKind, "other">, text: string, language: string, signal: AbortSignal) {
    const { send } = this.options;
    if (kind === "document" || kind === "listen") {
      send({ type: "tab", tab: kind });
      // Listening needs the user's own tick first, so it is never started by voice.
      if (kind === "document") await this.answer(text, language, signal);
    } else if (kind === "scam") {
      send({ type: "tab", tab: "scam" });
      await this.describeCall(text, signal);
    } else {
      send({ type: "tab", tab: this.tabOf(kind) });
      this.startForm(kind, "en", false);
      await this.fillForm(text, signal);
    }
  }

  private async answer(question: string, language: string, signal: AbortSignal) {
    const { client, send, say } = this.options;
    if (!this.document) {
      send({ type: "notice", text: this.words.noDocument });
      return say(this.words.noDocument, phraseLanguage(this.options.language()));
    }
    send({ type: "thinking" });
    const answer = await askDocument(client, this.document, this.masker, question, language, this.earlier, signal);
    signal.throwIfAborted();
    if (!answer.found) {
      const spoken = phraseLanguage(language);
      send({ type: "answer", question, ...answer, text: SAY[spoken].notFound });
      return say(SAY[spoken].notFound, spoken);
    }
    this.earlier.push({ question, answer: answer.text });
    send({ type: "answer", question, ...answer });
    // Private numbers are shown but not sent to the voice service.
    say(this.masker.mask(answer.text).replace(/\[HIDDEN-\d+\]/g, "…"), language);
  }

  private async describeCall(text: string, signal: AbortSignal) {
    this.options.send({ type: "thinking" });
    const { scam, signs } = await this.judge(text, signal);
    signal.throwIfAborted();
    this.showScam(scam, signs, true);
  }

  private async judge(text: string, signal: AbortSignal): Promise<{ scam: boolean; signs: Sign[] }> {
    const local = findSigns(text);
    try {
      return await judgeScam(this.options.client, text, this.masker, signal);
    } catch (error) {
      if (signal.aborted) throw error;
      // A lost connection must not hide a scam.
      return { scam: looksLikeScam(local), signs: local };
    }
  }

  private showScam(scam: boolean, signs: Sign[], speak: boolean) {
    const { send, say } = this.options;
    const level = scam ? "alert" : signs.length ? "watch" : "none";
    send({ type: "scam", level, signs });
    if (!speak) return;
    const spoken = phraseLanguage(this.options.language());
    const guide = GUIDANCE[spoken]!;
    say(level === "alert" ? guide.alertSpoken : level === "watch" ? guide.someSigns : guide.noSigns, spoken);
  }

  // Live listening

  async startLive(): Promise<void> {
    if (this.live) return;
    const { send } = this.options;
    const cancel = new AbortController();
    const transcript = new LiveTranscript({
      apiKey: this.options.apiKey, url: this.options.liveUrl,
      onPartial: (text) => send({ type: "live-partial", text }),
      onFinal: (text) => this.heardLine(text),
      onLost: (message) => { send({ type: "live-error", text: message }); void this.stopLive(false); },
    });
    const live: Live = (this.live = {
      transcript, cancel, lines: [], checked: 0, comparing: null, judging: null, judgedAt: 0,
      signs: new Set(), alerted: false, findings: [], unchecked: 0,
      timer: setTimeout(() => void this.stopLive(true), MAX_LIVE_MS),
    });
    send({ type: "live", state: "starting" });
    try {
      await transcript.start();
    } catch (error) {
      if (this.live === live) await this.stopLive(false);
      throw error;
    }
    if (this.live === live) send({ type: "live", state: "on" });
    else await transcript.stop();
  }

  liveAudio(chunk: Buffer): void {
    this.live?.transcript.audio(chunk);
  }

  async stopLive(summary: boolean, speak = false): Promise<void> {
    const live = this.live;
    if (!live) return;
    clearTimeout(live.timer);
    if (summary) {
      await live.transcript.stop();
      // Let the last sentences be checked before summing up.
      while (live.comparing || live.judging) await Promise.all([live.comparing, live.judging]);
    }
    if (this.live !== live) return;
    this.live = null;
    live.cancel.abort();
    if (!summary) await live.transcript.stop();
    this.options.send({ type: "live", state: "off" });
    if (!summary || !this.document) return;
    const words = this.words;
    const of = (verdict: ClaimCheck["verdict"]) => live.findings.filter((check) => check.verdict === verdict);
    const [different, missing] = [of("contradicts"), of("not_written")];
    const parts = [
      different.length && words.different(different.length), missing.length && words.missing(missing.length),
      live.unchecked && words.unchecked(live.unchecked),
    ].filter(Boolean);
    // "No differences" is only true if every line was really compared.
    const text = parts.length ? parts.join(" ") : words.clean;
    this.options.send({ type: "live-summary", text });
    if (speak) {
      const notes = different.slice(0, 4).map(({ note }) => this.masker.mask(note).replace(/\[HIDDEN-\d+\]/g, "…"));
      this.options.say([text, ...notes].join(" "), phraseLanguage(this.options.language()));
    }
  }

  private heardLine(text: string) {
    const live = this.live;
    if (!live) return;
    const line = { id: live.lines.length + 1, text };
    live.lines.push(line);
    this.options.send({ type: "live-line", line });
    this.watchForScam(live);
    this.compare(live);
  }

  private watchForScam(live: Live) {
    if (live.judging || live.alerted) return;
    const recent = live.lines.slice(-RECENT_LINES).map(({ text }) => text).join("\n");
    const fresh = live.lines.length - live.judgedAt;
    if (!fresh || (findSigns(recent).length < 2 && fresh < QUIET_LINES)) return;
    live.judgedAt = live.lines.length;
    live.judging = this.judge(recent, live.cancel.signal).then(({ scam, signs }) => {
      if (this.live !== live) return;
      signs.forEach((sign) => live.signs.add(sign));
      live.alerted = scam;
      if (scam || signs.length) this.showScam(scam, SIGNS.filter((sign) => live.signs.has(sign)), scam);
    }).catch(() => {}).finally(() => {
      live.judging = null;
      // More may have been said meanwhile.
      if (this.live === live) this.watchForScam(live);
    });
  }

  /** One check at a time. Lines spoken meanwhile are checked together in the next one. */
  private compare(live: Live) {
    const { document } = this;
    if (!document || live.comparing) return;
    const lines = live.lines.slice(live.checked);
    if (!lines.length) return;
    const before = live.lines.slice(Math.max(0, live.checked - 2), live.checked);
    live.checked = live.lines.length;
    const { client, send } = this.options;
    live.comparing = checkClaims(client, document, this.masker, lines, before, this.options.language(), live.cancel.signal)
      .then(({ checks, unchecked }) => {
        if (this.live !== live) return;
        live.findings.push(...checks);
        send({ type: "live-checks", lines: lines.map(({ id }) => id).filter((id) => !unchecked.includes(id)), checks });
        live.unchecked += unchecked.length;
        if (unchecked.length) send({ type: "live-checks", lines: unchecked, checks: null });
      }, () => {
        // Say so, or a missed check would look like a match.
        if (this.live !== live) return;
        live.unchecked += lines.length;
        send({ type: "live-checks", lines: lines.map(({ id }) => id), checks: null });
      })
      .finally(() => {
        live.comparing = null;
        if (this.live === live) this.compare(live);
      });
  }

  // Reports and drafts

  startForm(kind: FormKind, language: DocLanguage, speak = true) {
    const presets = FORMS[kind].fields.flatMap(({ key, preset }) => (preset ? [[key, preset]] : []));
    this.form = { kind, language, values: Object.fromEntries(presets) as Values };
    this.saved = null;
    this.showForm(speak);
  }

  closeForm() {
    this.form = null;
    this.options.send({ type: "form", form: null });
  }

  setLanguage(language: DocLanguage) {
    if (!this.form) return;
    this.form.language = language;
    this.showForm(false);
  }

  setField(key: string, raw: string) {
    const field = this.form && FORMS[this.form.kind].fields.find((field) => field.key === key);
    if (!this.form || !field) return;
    const value = cleanValue(field, raw);
    if (value === null) delete this.form.values[key];
    else this.form.values[key] = value;
    this.showForm(false);
  }

  private async fillForm(text: string, signal: AbortSignal) {
    const form = this.form;
    if (!form) return;
    this.options.send({ type: "thinking" });
    const asked = missingFields(form.kind, form.values)[0];
    const found = await extractValues(this.options.client, form.kind, form.values, asked, text, form.language, this.masker, signal);
    if (signal.aborted || this.form !== form) return;
    Object.assign(form.values, found);
    this.showForm(true, !Object.keys(found).length);
  }

  private showForm(speak: boolean, unheard = false) {
    const { form } = this;
    if (!form) return;
    const missing = missingFields(form.kind, form.values);
    const language = phraseLanguage(this.options.language());
    const label = missing[0]?.label[language === "hi-IN" ? 1 : language === "ta-IN" ? 2 : 0];
    const next = label ? `${unheard ? `${this.words.noAnswer} ` : ""}${this.words.tell} ${label}` : this.words.ready;
    this.options.send({ type: "form", form: {
      kind: form.kind, language: form.language, values: { ...form.values }, missing: missing.map(({ key }) => key), next,
      text: missing.length ? null : draftText(form.kind, form.values, form.language),
    } });
    if (speak) this.options.say(next, language);
  }

  /** Saves the text as the user last saw it, with their own changes. */
  async save(text: string): Promise<void> {
    if (!this.form || missingFields(this.form.kind, this.form.values).length || !text.trim()) return;
    const files = await saveDocument(text, this.form.kind, this.options.folder);
    this.saved = files[0]!;
    this.options.send({ type: "saved", files });
  }

  async showSaved(): Promise<void> {
    if (this.saved) await this.options.desktop.launch("nautilus", ["--select", this.saved]);
  }
}
