import type { Desktop } from "../desktop.ts";
import { phraseLanguage } from "../phrases.ts";
import type { SavedFile, Tab, ToUi } from "../protocol.ts";
import type { RouteKind } from "../request.ts";
import { sarvamRouter } from "../request.ts";
import type { SarvamClient } from "../sarvam.ts";
import { askDocument, keyPoints, type Source } from "./answer.ts";
import { CaseFile, type CaseEvent } from "./casefile.ts";
import { compareDocuments } from "./compare.ts";
import { searchJudgments } from "./judgments.ts";
import { findMissing } from "./protections.ts";
import { readProblem } from "./problem.ts";
import { research, section } from "./research.ts";
import { plan, type Facts } from "./routes.ts";
import { calendar, findDeadlines, setDate, type Deadline, type DeadlineResult } from "./deadlines.ts";
import { DocumentError, Masker, readDocument, type Clause, type LegalDocument } from "./document.ts";
import { draftText, extractValues, type ConfirmPoint } from "./draft.ts";
import { cleanValue, FORMS, missingFields, type DocLanguage, type FormKind, type Values } from "./fields.ts";
import { saveCalendar, saveCase, saveDocument } from "./files.ts";
import { GUIDANCE } from "./guidance.ts";
import { checkClaims, LiveTranscript, type ClaimCheck, type Line } from "./listen.ts";
import { checkNotice } from "./notice.ts";
import type { Arrival } from "./notice-kinds.ts";
import { readDate, todayIso } from "./numbers.ts";
import { findSigns, judgeScam, looksLikeScam, SIGNS, type Sign } from "./scam.ts";
import { findParts } from "./search.ts";
import { findTraps } from "./traps.ts";
import { workOut } from "./whatif.ts";

/** Find the rule for a sum in a long document. */
const SUM_WORDS = "surrender refund cancel premium fee percent payable amount deposit penalty charge rate वापसी प्रीमियम प्रतिशत शुल्क राशि கட்டணம் பிரீமியம் சதவீதம் தொகை".split(" ");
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
  /** Makes a saved file downloadable by this page. */
  share(path: string): SavedFile;
  desktop: Desktop;
  send(message: ToUi): void;
  say(text: string, language: string): void;
  /** The language of the page. */
  language(): string;
  /** For court judgments. Without it they are not searched. */
  kanoonToken?: string;
  fetchFn?: typeof fetch;
  /** Longest a single live-listening session may run. */
  liveMaxMs?: number;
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
    notFound: "इस दस्तावेज़ में यह जानकारी नहीं मिली।", unproven: "पक्का जवाब नहीं मिल पाया, लेकिन इन हिस्सों में इसका ज़िक्र है।", noReply: "Sarvam से जवाब नहीं मिला। थोड़ी देर में फिर पूछिए।", noDocument: "पहले अपना दस्तावेज़ जोड़िए।", tell: "बताइए:",
    ready: "सारी ज़रूरी जानकारी मिल गई। स्क्रीन पर पढ़कर जाँच लीजिए।", noAnswer: "यह जानकारी समझ नहीं आई।",
    different: (n: number) => `${n} बातें दस्तावेज़ से अलग थीं।`, missing: (n: number) => `${n} वादे दस्तावेज़ में नहीं हैं।`,
    unchecked: (n: number) => `${n} बातों का मिलान नहीं हो पाया।`,
    sum: (result: string) => `दस्तावेज़ के नियम से हिसाब: ${result}`, noSum: "इसका पक्का हिसाब नहीं लगा पाए, लेकिन नियम यहाँ लिखा है।", added: "आपके बयान में जोड़ दिया।",
    noticeStrong: "सावधान। इस नोटिस में धोखाधड़ी के पक्के संकेत हैं। पैसे मत दीजिए और कोई कोड मत बताइए। पहले दफ़्तर से खुद पता कीजिए।", noticeUnknown: "यह नोटिस असली है या नहीं, मैं नहीं बता सकता। इसे अनदेखा मत कीजिए। दफ़्तर से पता कीजिए।",
    noLaw: "इस सवाल का पक्का जवाब रखे हुए कानूनों में नहीं मिला।", planReady: "आगे क्या करना है, स्क्रीन पर लिख दिया है।",
    clean: "कोई अलग बात नहीं मिली। साइन करने से पहले दस्तावेज़ खुद भी पढ़िए।",
  },
  "ta-IN": {
    notFound: "இந்த ஆவணத்தில் இந்தத் தகவல் கிடைக்கவில்லை.", unproven: "உறுதியான பதில் கிடைக்கவில்லை. ஆனால் இந்தப் பகுதிகளில் இது குறிப்பிடப்பட்டுள்ளது.", noReply: "Sarvam-இடமிருந்து பதில் வரவில்லை. சிறிது நேரம் கழித்து மீண்டும் கேளுங்கள்.", noDocument: "முதலில் உங்கள் ஆவணத்தைச் சேர்க்கவும்.", tell: "சொல்லுங்கள்:",
    ready: "தேவையான விவரங்கள் கிடைத்துவிட்டன. திரையில் படித்துச் சரிபாருங்கள்.", noAnswer: "இந்த விவரம் புரியவில்லை.",
    different: (n: number) => `${n} விஷயங்கள் ஆவணத்திலிருந்து வேறுபட்டன.`, missing: (n: number) => `${n} வாக்குறுதிகள் ஆவணத்தில் இல்லை.`,
    unchecked: (n: number) => `${n} விஷயங்களை ஒப்பிட முடியவில்லை.`,
    sum: (result: string) => `ஆவணத்தின் விதிப்படி கணக்கு: ${result}`, noSum: "உறுதியாகக் கணக்கிட முடியவில்லை. ஆனால் விதி இங்கே உள்ளது.", added: "உங்கள் கூற்றில் சேர்க்கப்பட்டது.",
    noticeStrong: "எச்சரிக்கை. இந்த அறிவிப்பில் வலுவான மோசடி அறிகுறிகள் உள்ளன. பணம் செலுத்தாதீர்கள். முதலில் அலுவலகத்தில் நீங்களே விசாரியுங்கள்.", noticeUnknown: "இந்த அறிவிப்பு உண்மையா என்று சொல்ல முடியாது. இதைப் புறக்கணிக்காதீர்கள். அலுவலகத்தில் விசாரியுங்கள்.",
    noLaw: "சேமித்துள்ள சட்டங்களில் இதற்கு உறுதியான பதில் கிடைக்கவில்லை.", planReady: "அடுத்து என்ன செய்வது என்று திரையில் எழுதியுள்ளேன்.",
    clean: "வேறுபாடு எதுவும் கிடைக்கவில்லை. கையெழுத்திடும் முன் ஆவணத்தை நீங்களும் படியுங்கள்.",
  },
  "en-IN": {
    notFound: "I couldn't find this in the document.", unproven: "I couldn't confirm an answer, but these parts mention it.", noReply: "Sarvam didn't reply, so I couldn't check. Please ask again in a moment.", noDocument: "Add your document first.", tell: "Please tell me:",
    ready: "I have everything I need. Please read it on the screen and check it.", noAnswer: "I didn't catch that detail.",
    different: (n: number) => `${n} ${n === 1 ? "thing was" : "things were"} different from the document.`,
    missing: (n: number) => `${n} ${n === 1 ? "promise is" : "promises are"} not in the document.`,
    unchecked: (n: number) => `${n} ${n === 1 ? "thing" : "things"} couldn't be checked.`,
    sum: (result: string) => `By the document's rule: ${result}`, noSum: "I couldn't work this out for certain, but the rule is written here.", added: "Added to your account.",
    noticeStrong: "Be careful. This notice has strong warning signs of fraud. Don't pay or share any code. Check with the office yourself first.", noticeUnknown: "I can't tell if this notice is real. Don't ignore it. Check with the office.",
    noLaw: "I couldn't prove an answer from the Acts I have.", planReady: "I have put the next steps on the screen.",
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
  private form: { kind: FormKind; values: Values; language: DocLanguage; points: ConfirmPoint[] } | null = null;
  /** A sum that is waiting for a detail from the user. */
  private sum: { words: string[]; parts: Clause[] } | null = null;
  /** Kept after listening stops, for a letter. */
  private findings: ClaimCheck[] = [];
  /** Dates found in the document, and in the notice on the scam screen. */
  private deadlines: Record<"document" | "notice", Deadline[]> = { document: [], notice: [] };
  /** Checks that belong to the open document. */
  private checks = new AbortController();
  private notice: { document: LegalDocument; masker: Masker; cancel: AbortController } | null = null;
  private case: { file: CaseFile; masker: Masker; cancel: AbortController } | null = null;
  /** The latest saved file, for showing in its folder. */
  private saved: string | null = null;
  private lawQuestion = "";
  private problem: { story: string; facts: Facts; masker: Masker } | null = null;

  constructor(options: DeskOptions) {
    this.options = options;
    this.route = sarvamRouter(options.client);
  }

  private get words() { return SAY[phraseLanguage(this.options.language())]; }

  /** Speech or typing on any tab but Other tasks. Returns the words if they are a job for the browser agent. */
  async hear(tab: Tab, text: string, language: string): Promise<string | null> {
    const { signal } = this.restart();
    if (this.form && this.tabOf(this.form.kind) === tab) await this.fillForm(text, signal);
    else if (tab === "draft" && this.case) this.tellCase(text);
    else if (tab === "law") await this.askLaw(text, language, signal);
    else if (tab === "problem") await this.tellProblem(text, signal);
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
    this.checks.abort();
    this.checks = new AbortController();
    this.notice?.cancel.abort();
    this.case?.cancel.abort();
  }

  async close(): Promise<void> {
    this.stop();
    await this.stopLive(false);
    this.forget();
    this.notice = this.case = null;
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
      this.clearChecks();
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
    this.clearChecks();
    this.masker = new Masker();
    this.options.send({ type: "document", document: null });
  }

  private clearChecks() {
    this.checks.abort();
    this.checks = new AbortController();
    this.earlier = [];
    this.findings = [];
    this.deadlines.document = [];
    this.sum = null;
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
    } else if (kind === "law") {
      send({ type: "tab", tab: "law" });
      await this.askLaw(text, language, signal);
    } else if (kind === "problem") {
      send({ type: "tab", tab: "problem" });
      await this.tellProblem(text, signal);
    } else if (kind === "scam") {
      send({ type: "tab", tab: "scam" });
      await this.describeCall(text, signal);
    } else if (kind === "notice") {
      // The notice itself is needed, so only its screen is opened.
      send({ type: "tab", tab: "scam" });
    } else if (kind === "case") {
      send({ type: "tab", tab: "draft" });
      this.openCase();
      this.tellCase(text);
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
    const spoken = phraseLanguage(language);
    const waiting = this.sum;
    this.sum = null;
    if (waiting && await this.workOut([...waiting.words, question], waiting.parts, language, signal)) return;
    const answer = await askDocument(client, this.document, this.masker, question, language, this.earlier, signal).catch(() => null);
    signal.throwIfAborted();
    if (answer?.needsSum && !answer.found && await this.workOut([question], this.partsFor([]), language, signal, "", true)) return;
    if (!answer?.found) {
      // A failed call says nothing about the document, so never call it "not found".
      const text = SAY[spoken][!answer ? "noReply" : answer.sources.length ? "unproven" : "notFound"];
      send({ type: "answer", question, found: false, sources: answer?.sources ?? [], text });
      return say(text, spoken);
    }
    if (answer.needsSum) {
      // Without a sum, the rule itself is still a proven answer.
      const { text, sources } = answer;
      if (await this.workOut([question], this.partsFor(sources), language, signal, text) || !text) return;
    }
    this.earlier.push({ question, answer: answer.text });
    send({ type: "answer", question, ...answer });
    // Private numbers are shown but not sent to the voice service.
    say(this.masker.mask(answer.text).replace(/\[HIDDEN-\d+\]/g, "…"), language);
  }

  /** A sum needs every figure, but a long document only confuses the model. */
  private partsFor(sources: Source[]): Clause[] {
    const { clauses } = this.document!;
    if (clauses.reduce((sum, { text }) => sum + text.length, 0) <= 15_000) return clauses;
    if (!sources.length) return findParts(clauses, { subject: "", words: SUM_WORDS });
    return clauses.filter(({ id }) => sources.some(({ clause }) => Math.abs(clause - id) <= 2));
  }

  /** False if the user has moved on to another question, or the rule alone has to be the answer. */
  private async workOut(words: string[], parts: Clause[], language: string, signal: AbortSignal, rule = "", quiet = false): Promise<boolean> {
    const { client, send, say } = this.options;
    const spoken = phraseLanguage(language);
    const question = words[0]!;
    const reply = await workOut(client, this.document!, parts, this.masker, words, language, signal).catch(() => null);
    signal.throwIfAborted();
    if (reply?.type === "other" || ((rule || quiet) && (!reply || reply.type === "unclear"))) return false;
    let text = SAY[spoken].noReply;
    if (!reply) send({ type: "answer", question, found: false, sources: [], text });
    else if (reply.type === "ask") {
      this.sum = { words, parts };
      text = [this.masker.mask(rule).replace(/\[HIDDEN-\d+\]/g, "…"), reply.question].filter(Boolean).join(" ");
      send({ type: "answer", question, found: false, sources: [], text });
    } else if (reply.type === "unclear") {
      text = SAY[spoken].noSum;
      send({ type: "answer", question, found: false, sources: reply.sources, text });
    } else {
      text = SAY[spoken].sum(reply.sum.result);
      this.earlier.push({ question, answer: text });
      send({ type: "answer", question: words.join(" · "), found: true, sources: reply.sum.sources, text, steps: reply.sum.steps });
    }
    say(text, spoken);
    return true;
  }

  // Checks on the open document

  async findTraps(): Promise<void> {
    const { document, checks: { signal } } = this;
    if (!document) return;
    // Null says that the check failed, which must not look like a clean document.
    const result = await findTraps(this.options.client, document, this.masker, this.options.language(), signal).catch(() => null);
    if (this.document === document) this.options.send({ type: "traps", result });
  }

  async findDeadlines(): Promise<void> {
    const { document, checks: { signal } } = this;
    if (!document) return;
    const found = await findDeadlines(this.options.client, document, this.masker, this.options.language(), signal).catch(() => null);
    if (this.document !== document) return;
    this.showDeadlines("document", found);
  }

  private showDeadlines(of: "document" | "notice", found: DeadlineResult | null) {
    this.deadlines[of] = found?.deadlines ?? [];
    this.options.send({ type: "deadlines", of, deadlines: found?.deadlines ?? null, unread: found?.unread ?? 0 });
  }

  setDeadline(of: "document" | "notice", id: number, date: string): void {
    this.deadlines[of] = this.deadlines[of].map((item) => (item.id === id ? setDate(item, date) : item));
    this.options.send({ type: "deadlines", of, deadlines: this.deadlines[of], unread: null });
  }

  /** Writes a calendar file. GNOME Calendar then asks the user before adding anything. */
  async saveDeadlines(of: "document" | "notice"): Promise<void> {
    const ahead = this.deadlines[of].filter(({ date }) => date && date >= todayIso());
    const name = (of === "document" ? this.document : this.notice?.document)?.name;
    if (!ahead.length || !name) return;
    const file = await saveCalendar(calendar(ahead, name), this.options.folder);
    this.options.send({ type: "saved", what: "reminders", files: [this.options.share(file)] });
    await this.options.desktop.launch("gnome-calendar", [file]);
  }

  async findProtections(): Promise<void> {
    const { document, checks: { signal } } = this;
    if (!document) return;
    const result = await findMissing(this.options.client, document, this.masker, signal).catch(() => null);
    if (this.document === document) this.options.send({ type: "protections", result });
  }

  /** The open document is the earlier version, and the file given here is the newer one. */
  async compareWith(data: Buffer, name: string, allowUpload: boolean): Promise<void> {
    const { document, masker, checks: { signal } } = this;
    if (!document) return;
    const { client, send } = this.options;
    const newer = await readDocument(data, name, { client, allowUpload, signal });
    const result = await compareDocuments(client, document, newer, masker, this.options.language(), signal).catch(() => null);
    if (this.document === document) send({ type: "comparison", result });
  }

  // Law

  private async askLaw(question: string, language: string, signal: AbortSignal) {
    const { client, send, say, kanoonToken } = this.options;
    send({ type: "thinking" });
    const answer = await research(client, question, language, new Masker(), signal).catch(() => null);
    signal.throwIfAborted();
    this.lawQuestion = question;
    send({ type: "law", question, answer, judgmentsReady: !!kanoonToken });
    const spoken = phraseLanguage(language);
    if (answer?.found) say(answer.text, language);
    else say(SAY[spoken][answer ? "noLaw" : "noReply"], spoken);
  }

  /** Sends the question to Indian Kanoon, a service outside India's government and outside Sarvam. */
  async findJudgments(): Promise<void> {
    const { kanoonToken, fetchFn, send } = this.options;
    const question = this.lawQuestion;
    if (!kanoonToken || !question) return;
    const masker = new Masker();
    const results = await searchJudgments(masker.mask(question), kanoonToken, AbortSignal.timeout(30_000), fetchFn).catch(() => null);
    if (this.lawQuestion === question) send({ type: "judgments", results });
  }

  // Solving a problem

  private async tellProblem(text: string, signal: AbortSignal) {
    const { client, send, say } = this.options;
    send({ type: "thinking" });
    const masker = this.problem?.masker ?? new Masker();
    const story = [this.problem?.story, text.trim()].filter(Boolean).join("\n").slice(0, 4_000);
    const facts = await readProblem(client, story, masker, signal).catch(() => null);
    signal.throwIfAborted();
    if (!facts) {
      send({ type: "problem-failed" });
      return say(this.words.noReply, phraseLanguage(this.options.language()));
    }
    this.problem = { story, facts, masker };
    this.showProblem();
    say(this.words.planReady, phraseLanguage(this.options.language()));
  }

  setProblem({ category, party, amount, date }: Omit<Facts, "complained">): void {
    if (!this.problem) return;
    this.problem.facts = {
      category, party: party.trim().slice(0, 120), amount: Number.isSafeInteger(amount) && amount > 0 ? amount : 0,
      date: readDate(date)[0] === date && date <= todayIso() ? date : "", complained: this.problem.facts.complained,
    };
    this.showProblem();
  }

  clearProblem(): void {
    this.problem = null;
    this.options.send({ type: "problem", state: null });
  }

  private showProblem() {
    if (!this.problem) return;
    const { story, facts } = this.problem;
    const route = plan(facts, todayIso());
    this.options.send({ type: "problem", state: { story, facts, plan: route, law: route.law.flatMap(([act, number]) => section(act, number) ?? []) } });
  }

  /** Opens the right letter with what is already known. */
  draftProblem(): void {
    if (!this.problem) return;
    const { story, facts } = this.problem;
    const kind = plan(facts, todayIso()).draft;
    if (!kind) return;
    this.startForm(kind, "en", false);
    const known: Record<string, string> = { company: facts.party, amount: facts.amount ? String(facts.amount) : "", deposit: facts.amount ? String(facts.amount) : "", when: facts.date };
    // The letter is only filled with what fits its fields.
    for (const { key } of FORMS[kind].fields) if (known[key]) this.form!.values[key] = known[key];
    if (kind === "consumer") this.form!.values.problem = story;
    if (kind === "report") this.form!.values.what = story;
    this.options.send({ type: "tab", tab: this.tabOf(kind) });
    this.showForm(true);
  }

  caseFromProblem(): void {
    if (!this.problem) return;
    const { story } = this.problem;
    this.options.send({ type: "tab", tab: "draft" });
    this.openCase();
    if (this.case && !this.case.file.state.story) this.case.file.tell(story);
    this.showCase();
  }

  async saveProblemReminders(): Promise<void> {
    if (!this.problem) return;
    const language = this.options.language();
    const at = language === "hi-IN" ? 1 : language === "ta-IN" ? 2 : 0;
    const deadlines: Deadline[] = plan(this.problem.facts, todayIso()).reminders.map(({ date, what }, i) =>
      ({ id: i + 1, what: what[at], date, options: [], from: null, monthly: false, clause: 0, page: 0, quote: "" }));
    if (!deadlines.length) return;
    const file = await saveCalendar(calendar(deadlines, "SarvamVerse"), this.options.folder);
    this.options.send({ type: "saved", what: "problem", files: [this.options.share(file)] });
    await this.options.desktop.launch("gnome-calendar", [file]);
  }

  // Notices

  async openNotice(data: Buffer, name: string, allowUpload: boolean, arrived: Arrival): Promise<void> {
    this.forgetNotice();
    const { client, send } = this.options;
    const cancel = new AbortController();
    const document = await readDocument(data, name, { client, allowUpload, signal: cancel.signal });
    const notice = (this.notice = { document, masker: new Masker(), cancel });
    send({ type: "notice-open", name: document.name });
    const language = this.options.language();
    void Promise.all([
      checkNotice(client, document, notice.masker, arrived, language, cancel.signal).catch(() => null),
      findDeadlines(client, document, notice.masker, language, cancel.signal).catch(() => null),
    ]).then(([check, deadlines]) => {
      if (this.notice !== notice) return;
      send({ type: "notice-check", check });
      this.showDeadlines("notice", deadlines);
      if (check) this.options.say(this.words[check.level === "strong" ? "noticeStrong" : "noticeUnknown"], phraseLanguage(language));
    });
  }

  forgetNotice(): void {
    this.notice?.cancel.abort();
    this.notice = null;
    this.deadlines.notice = [];
    this.options.send({ type: "notice-open", name: null });
  }

  // Case file

  openCase(): void {
    this.closeForm();
    this.case ??= { file: new CaseFile(), masker: new Masker(), cancel: new AbortController() };
    this.showCase();
  }

  closeCase(): void {
    this.case?.cancel.abort();
    this.case = null;
    this.options.send({ type: "case", state: null });
  }

  private showCase() {
    if (this.case) this.options.send({ type: "case", state: this.case.file.state });
  }

  private tellCase(text: string) {
    this.case?.file.tell(text);
    this.showCase();
    this.options.say(this.words.added, phraseLanguage(this.options.language()));
  }

  async addToCase(data: Buffer, name: string, send: "yes" | "no" | "skip"): Promise<void> {
    const open = this.case;
    if (!open) return;
    await open.file.add(data, name, send, this.options.client, AbortSignal.timeout(180_000));
    if (this.case === open) this.showCase();
  }

  removeFromCase(id: number): void {
    this.case?.file.remove(id);
    this.showCase();
  }

  async buildCase(story: string): Promise<void> {
    const open = this.case;
    if (!open) return;
    open.cancel.abort();
    open.cancel = new AbortController();
    open.file.edit(story, null);
    const problem = await open.file.build(this.options.client, open.masker, this.options.language(), open.cancel.signal).then(() => null, () => true);
    if (this.case !== open) return;
    this.showCase();
    if (problem) this.options.send({ type: "case-failed" });
  }

  async saveCase(name: string, story: string, events: CaseEvent[], language: DocLanguage): Promise<void> {
    const open = this.case;
    if (!open) return;
    open.file.edit(story, events);
    const { state } = open.file;
    const file = await saveCase({ name, story: state.story, events: state.events ?? [], parts: open.file.parts(), language }, this.options.folder);
    this.saved = file;
    this.options.send({ type: "saved", what: "case", files: [this.options.share(file)] });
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
    this.findings = [];
    const live: Live = (this.live = {
      transcript, cancel, lines: [], checked: 0, comparing: null, judging: null, judgedAt: 0,
      signs: new Set(), alerted: false, findings: [], unchecked: 0,
      timer: setTimeout(() => void this.stopLive(true), this.options.liveMaxMs ?? MAX_LIVE_MS),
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
    this.findings = [...different, ...missing];
    this.options.send({ type: "findings", findings: this.findings });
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
    this.form = { kind, language, values: Object.fromEntries(presets) as Values, points: [] };
    this.saved = null;
    this.showForm(speak);
  }

  /** A letter with only the points the user ticked. */
  startConfirm(picks: number[], language: DocLanguage) {
    const points = this.findings.filter((_, i) => picks.includes(i));
    if (!points.length) return;
    this.startForm("confirm", language, false);
    this.form!.points = points;
    this.form!.values.talkedOn = todayIso();
    if (this.document) this.form!.values.about = this.document.name.replace(/\.(pdf|docx|jpe?g|png)$/i, "");
    this.options.send({ type: "tab", tab: "draft" });
    this.showForm(true);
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
      text: missing.length ? null : draftText(form.kind, form.values, form.language, new Date(), form.points),
    } });
    if (speak) this.options.say(next, language);
  }

  /** Saves the text as the user last saw it, with their own changes. */
  async save(text: string): Promise<void> {
    if (!this.form || missingFields(this.form.kind, this.form.values).length || !text.trim()) return;
    const files = await saveDocument(text, this.form.kind, this.options.folder);
    this.saved = files[0]!;
    this.options.send({ type: "saved", what: "form", files: files.map((file) => this.options.share(file)) });
  }

  /** Only reaches a real folder on the user's own computer. A shared server's desktop does nothing. */
  async showSaved(): Promise<void> {
    if (this.saved) await this.options.desktop.launch("nautilus", ["--select", this.saved]);
  }
}
