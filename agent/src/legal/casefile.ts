import { createHash } from "node:crypto";
import type { SarvamClient } from "../sarvam.ts";
import { list, object, prove, RULES, spokenName, unprovenNumbers } from "./answer.ts";
import { DocumentError, fileType, languageName, readDocument, renderClauses, splitClauses, type LegalDocument, type Masker } from "./document.ts";
import type { CasePart } from "./files.ts";
import { readDate } from "./numbers.ts";
import { parse } from "./parse.ts";

export const MAX_CASE_FILES = 15;
const MAX_CASE_BYTES = 60 * 1024 * 1024;
const MAX_CASE_CHARS = 60_000;

export interface CaseEvent {
  /** YYYY-MM-DD, or empty if it isn't known. */
  date: string;
  what: string;
  /** The number of the file, or 0 for the person's own account. */
  source: number;
  /** The proof. Empty for events the user typed. */
  quote: string;
}
export interface CaseState {
  files: { id: number; name: string; read: boolean }[];
  story: string;
  /** Null until the timeline was made. */
  events: CaseEvent[] | null;
}
interface Evidence { id: number; name: string; data: Buffer; document: LegalDocument | null }

const SYSTEM = `You list what happened, in order, from a person's own account and their papers. Reply with JSON.
Each source is between <document> tags after its number. Source 0 is the person's own account.
events: up to 12 for each source, only things that happened, such as a payment, a call, a promise, a letter or a visit. Skip rules, terms and advice.
source: the number of the source.
what: one short, neutral sentence in the language asked for, saying only what the quote says. No opinions, blame or guesses.
date: the date of that event, copied exactly as it is written in that source, or empty if that source does not give it. Never guess a date or a year.
${RULES}`;

/** The papers and the story for one dispute. Kept in memory only. */
export class CaseFile {
  private files: Evidence[] = [];
  private lastId = 0;
  story = "";
  events: CaseEvent[] | null = null;

  get state(): CaseState {
    return { files: this.files.map(({ id, name, document }) => ({ id, name, read: !!document })), story: this.story, events: this.events };
  }

  /** "skip" adds a scan without reading it, so it isn't sent anywhere. */
  async add(data: Buffer, name: string, send: "yes" | "no" | "skip", client: SarvamClient, signal: AbortSignal): Promise<void> {
    if (this.files.length >= MAX_CASE_FILES || this.files.reduce((sum, file) => sum + file.data.length, data.length) > MAX_CASE_BYTES) throw new DocumentError("size");
    const document = await readDocument(data, name, { client, allowUpload: send === "yes", signal }).catch((error: unknown) => {
      // The file itself is still evidence, even if there is no text to read.
      if (error instanceof DocumentError && (error.problem === "empty" || (error.problem === "scan" && send === "skip"))) return null;
      throw error;
    });
    this.files.push({ id: ++this.lastId, name: name.replace(/\p{C}/gu, "").slice(0, 120) || "file", data, document });
    this.events = null;
  }

  remove(id: number): void {
    this.files = this.files.filter((file) => file.id !== id);
    this.events = null;
  }

  tell(text: string): void {
    this.story = [this.story, text.trim()].filter(Boolean).join("\n").slice(0, 10_000);
    this.events = null;
  }

  /** The user's own changes. An event can only point at a file that is here. */
  edit(story: string, events: CaseEvent[] | null): void {
    this.story = story.slice(0, 10_000);
    this.events = events?.filter(({ source }) => source === 0 || this.files.some(({ id }) => id === source))
      .map((event) => ({ ...event, date: readDate(event.date)[0] === event.date ? event.date : "" })) ?? null;
  }

  async build(client: SarvamClient, masker: Masker, language: string, signal: AbortSignal): Promise<void> {
    const told: LegalDocument = { name: "", pages: 1, clauses: splitClauses([this.story.replace(/([.।!?])\s+/g, "$1\n\n")]) };
    const sources = [{ id: 0, document: told }, ...this.files].flatMap(({ id, document }) => (document?.clauses.length ? [{ id, document }] : []));
    if (!sources.length) { this.events = []; return; }
    let room = MAX_CASE_CHARS;
    const texts = sources.map(({ id, document }) => {
      const text = renderClauses(document.clauses, masker);
      room -= text.length;
      return `Source ${id}:\n${text}`;
    });
    if (room < 0) throw new Error("These files are too long to read together. Remove the longest one");
    const reply = parse(await client.chat([
      { role: "system", content: SYSTEM },
      { role: "user", content: `${texts.join("\n\n")}\n\nWrite what in: ${spokenName(language)}. The person's account is in ${languageName(told.clauses)}.` },
    ], { name: "case_events", schema: object({ events: list(object({
      source: { type: "integer", enum: sources.map(({ id }) => id) }, clause: { type: "integer" }, quote: { type: "string" }, what: { type: "string" }, date: { type: "string" },
    }), 40) }) }, signal, 6_000, "medium"));
    const events = (Array.isArray(reply.events) ? reply.events as Record<string, unknown>[] : []).flatMap((raw): CaseEvent[] => {
      const from = sources.find(({ id }) => id === raw.source);
      const [source] = from ? prove([raw], from.document, masker) : [];
      if (!from || !source || typeof raw.what !== "string" || !raw.what.trim()) return [];
      const text = from.document.clauses.map((clause) => clause.text).join("\n");
      const what = masker.reveal(raw.what.trim());
      const written = typeof raw.date === "string" ? raw.date.trim() : "";
      const dates = written && squeeze(text).includes(squeeze(written)) ? readDate(written) : [];
      // A date with two meanings is left for the user, not guessed.
      return [{ date: dates.length === 1 ? dates[0]! : "", what: unprovenNumbers(what, text).length ? source.quote : what, source: from.id, quote: source.quote }];
    });
    this.events = sortEvents(events.filter((item, i) => events.findIndex(({ quote, source }) => quote === item.quote && source === item.source) === i));
  }

  parts(): CasePart[] {
    return this.files.map(({ id, name, data }) => ({ id, name, data, type: fileType(data)!, hash: createHash("sha256").update(data).digest("hex") }));
  }
}

const squeeze = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

/** Oldest first. Events without a date go last. */
export function sortEvents(events: CaseEvent[]): CaseEvent[] {
  return events.toSorted((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
}
