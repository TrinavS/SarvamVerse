import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SarvamClient } from "../sarvam.ts";

const run = promisify(execFile);
export const MAX_PAGES = 20;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_CHARS = 120_000;

export interface Clause {
  id: number;
  page: number;
  text: string;
}

export interface LegalDocument {
  name: string;
  pages: number;
  clauses: Clause[];
}

export type DocumentProblem = "type" | "size" | "pages" | "locked" | "empty" | "scan";
/** "scan" means the file has to go to Sarvam to be read, which needs the user's yes. */
export class DocumentError extends Error {
  readonly problem: DocumentProblem;
  constructor(problem: DocumentProblem) {
    super(`Document problem: ${problem}`);
    this.problem = problem;
  }
}

export interface ReadOptions {
  client: SarvamClient;
  /** The user agreed to send this file to Sarvam's document reader. */
  allowUpload: boolean;
  signal: AbortSignal;
}

export async function readDocument(data: Buffer, name: string, options: ReadOptions): Promise<LegalDocument> {
  if (data.length > MAX_FILE_BYTES) throw new DocumentError("size");
  const type = fileType(data);
  if (!type) throw new DocumentError("type");
  let pages = type === "pdf" ? await readPdf(data, options.signal) : null;
  if (!pages) {
    if (!options.allowUpload) throw new DocumentError("scan");
    pages = await options.client.readDocument(new Blob([new Uint8Array(data)], { type: MIME[type] }), `document.${type}`, options.signal);
    pages = pages.map(plainText);
  }
  const clauses = splitClauses(pages);
  if (!clauses.length) throw new DocumentError("empty");
  if (clauses.reduce((sum, { text }) => sum + text.length, 0) > MAX_CHARS) throw new DocumentError("pages");
  return { name: name.replace(/\p{C}/gu, "").slice(0, 120) || "document", pages: pages.length, clauses };
}

const MIME = {
  pdf: "application/pdf", jpg: "image/jpeg", png: "image/png",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** Goes by the content, because a file name can say anything. */
export function fileType(data: Buffer): keyof typeof MIME | null {
  if (data.subarray(0, 1024).includes("%PDF-")) return "pdf";
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  return data.subarray(0, 2).toString() === "PK" && data.includes("word/document.xml") ? "docx" : null;
}

/** Old Indian fonts draw Hindi or Tamil with English letters, so their text comes out as nonsense. */
const LEGACY_FONTS = /kruti|devlys|chanakya|walkman|shusha|bamini|tscii|shree-?(dev|tam)|aps-/i;

/** Reads typed text on this computer. Returns null if the pages are pictures. */
async function readPdf(data: Buffer, signal: AbortSignal): Promise<string[] | null> {
  const folder = await mkdtemp(join(tmpdir(), "sarvamverse-doc-"));
  try {
    const file = join(folder, "document.pdf");
    await writeFile(file, data, { mode: 0o600 });
    const tool = async (command: string, args: string[]) =>
      (await run(command, args, { signal, timeout: 20_000, maxBuffer: 20 * 1024 * 1024 })).stdout;
    const info = await tool("pdfinfo", [file]).catch((error: { stderr?: string }) => {
      signal.throwIfAborted();
      throw new DocumentError(/password/i.test(error.stderr ?? "") ? "locked" : "type");
    });
    const count = Number(/^Pages:\s+(\d+)/m.exec(info)?.[1]);
    if (!count) throw new DocumentError("empty");
    if (count > MAX_PAGES) throw new DocumentError("pages");
    const [text, fonts, images] = await Promise.all([
      tool("pdftotext", [file, "-"]), tool("pdffonts", [file]), tool("pdfimages", ["-list", file]),
    ]);
    const pages = text.split("\f").slice(0, count);
    const pictured = new Set(images.split("\n").slice(2).map((line) => Number(line.trim().split(/\s+/)[0])));
    // A page with a picture and hardly any text is a scan. A blank page has neither.
    const scanned = pages.some((page, i) => page.trim().length < 40 && pictured.has(i + 1));
    return scanned || LEGACY_FONTS.test(fonts) || !text.trim() ? null : pages;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** The document reader returns tables as HTML. */
function plainText(html: string): string {
  return html
    .replace(/<\/t[dh]>\s*<t[dh][^>]*>/gi, " | ").replace(/<\/tr>|<br\s*\/?>/gi, "\n").replace(/<[a-z/][^>]*>/gi, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

const NUMBERED = /^\s*(?:(?:clause|section|article|धारा|खंड|பிரிவு)\s+)?(?:\d{1,2}(?:\.\d{1,2})*[.)]|\d{1,2}(?:\.\d{1,2})+|\([a-z\d]{1,3}\))\s+\S/i;
const ENDS = /[.;:।?!]["')\]]?$/;
const LONG = 1_200;

export function splitClauses(pages: string[]): Clause[] {
  const parts: { page: number; text: string }[] = [];
  pages.forEach((page, index) => {
    let fresh = true;
    for (const raw of page.split("\n")) {
      const line = raw.replace(/\s+/g, " ").trim();
      if (!line) { fresh = true; continue; }
      const last = parts.at(-1);
      const carriesOn = last && last.page < index + 1 && fresh && !ENDS.test(last.text) && /^\p{Ll}/u.test(line);
      if (last && !NUMBERED.test(line) && (carriesOn || (!fresh && last.page === index + 1))) last.text += ` ${line}`;
      else parts.push({ page: index + 1, text: line });
      fresh = false;
    }
  });
  const joined: typeof parts = [];
  for (const part of parts) {
    const last = joined.at(-1);
    // A short line without an ending is a heading, which belongs to the text below it.
    if (last && last.text.length < 70 && !ENDS.test(last.text) && !NUMBERED.test(part.text)) last.text += `: ${part.text}`;
    else joined.push({ ...part });
  }
  return joined.flatMap(({ page, text }) => chunks(text).map((chunk) => ({ page, text: chunk })))
    .map((part, i) => ({ id: i + 1, ...part }));
}

function chunks(text: string): string[] {
  if (text.length <= LONG) return [text];
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.;।])\s+/)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + sentence.length < LONG) out[out.length - 1] = `${last} ${sentence}`;
    else out.push(sentence);
  }
  return out;
}

/** Ignores case, spacing and punctuation, but never changes what a number says. */
function plain(text: string): string {
  return text.normalize("NFKC").toLowerCase()
    .replace(/(?<=\p{Nd}),(?=\p{Nd})/gu, "").replace(/(?<=\p{Nd})\.(?=\p{Nd})/gu, "·")
    .replace(/[^\p{L}\p{M}\p{N}%·]+/gu, "");
}

/** A plain search would find "Rs 5,000" inside "Rs 50,000", so numbers may not be cut short. */
function includesWhole(text: string, piece: string): boolean {
  const cut = (inside: string, beyond: string) => /[\p{Nd}]/u.test(inside) && /[\p{Nd}·]/u.test(beyond);
  for (let at = text.indexOf(piece); at >= 0; at = text.indexOf(piece, at + 1)) {
    const end = at + piece.length;
    if (!cut(piece[0]!, text[at - 1] ?? "") && !cut(piece.at(-1)!, text[end] ?? "")) return true;
  }
  return false;
}

/** Finds the clause that really holds the quote. The model's own clause number is only a hint. */
export function findQuote(clauses: Clause[], quote: string, hint?: number): Clause | null {
  const pieces = quote.split(/\.{3,}|…/).map(plain).filter(Boolean);
  if (!pieces.length || pieces.join("").length < 6) return null;
  const holds = ({ text }: Clause) => {
    const whole = plain(text);
    return pieces.every((piece) => includesWhole(whole, piece));
  };
  const hinted = clauses.find(({ id }) => id === hint);
  return hinted && holds(hinted) ? hinted : (clauses.find(holds) ?? null);
}

const D = "[0-9०-९]";
const NOT_MONEY = String.raw`(?<!(?:₹|\brs\.?|\binr|रु\.?|ரூ\.?)\s?)(?<![0-9०-९,.])`;
const PRIVATE = new RegExp([
  String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)*`, // Email and UPI addresses.
  String.raw`\b[A-Z]{5}\d{4}[A-Z]\b`, // PAN.
  `${NOT_MONEY}(?:\\+?91[ -]?)?[6-9६-९]${D}{4}[ -]?${D}{5}(?!${D})`, // Mobile.
  `${NOT_MONEY}${D}{4}[ -]?${D}{4}[ -]?${D}{4}(?!${D})`, // Aadhaar.
  `${NOT_MONEY}${D}{9,18}(?!${D})`, // Account and policy numbers.
].join("|"), "giu");

// Only names and addresses that are clearly marked as such can be found. Others are not hidden.
const NAME_PART = String.raw`\p{Lu}[\p{L}\p{M}']+`;
const NAMES = new RegExp([
  String.raw`(?<=(?<![\p{L}])(?:Mr|Mrs|Ms|Shri|Smt|Sri|Kumari)\.?[ ]+)${NAME_PART}(?:[ ]+(?:\p{Lu}\.[ ]*)?${NAME_PART}){0,3}`,
  String.raw`(?<=(?:श्रीमती|श्री)[ ]+)[\p{Script=Devanagari}]+(?:[ ]+[\p{Script=Devanagari}]+(?=[ ]*(?:,|पुत्र|पुत्री|पत्नी|निवासी|।|$)))?`,
  String.raw`(?<=(?<![\p{L}])(?:Name|S\/o|D\/o|W\/o)[ ]*[:\-]?[ ]+)${NAME_PART}(?:[ ]+${NAME_PART}){0,3}`,
  String.raw`(?<=(?<![\p{L}])(?:[Rr]esiding at|[Rr]esident of|Address[ ]*[:\-])[ ]+)[^;\n()]{6,120}?(?=[ ]*(?:$|;|\(|\.[ ]+\p{Lu}|,?[ ]+(?:hereinafter|and)\b|\.$))`,
].join("|"), "gmu");
/** Words that follow "Name:" or a title on blank forms. */
const NOT_NAMES = /^(?:The|Of|And|Address|Date|Signature|Tenant|Landlord|Company|Bank)$/;

/** Swaps ID, phone and account numbers, and marked names and addresses, for tokens before text leaves this computer. */
export class Masker {
  private readonly values: string[] = [];

  private readonly names = new Set<string>();

  /** Learns the marked names first, so they are also hidden where they appear unmarked. */
  learn(text: string): void {
    for (const [name] of text.matchAll(NAMES)) if (name.length >= 3 && !NOT_NAMES.test(name)) this.names.add(name.trim());
  }

  mask(text: string): string {
    this.learn(text);
    const token = (value: string) => {
      let index = this.values.indexOf(value);
      if (index < 0) index = this.values.push(value) - 1;
      return `[HIDDEN-${index + 1}]`;
    };
    let out = text;
    // Longest first, so a full name goes before a part of it.
    for (const name of [...this.names].sort((a, b) => b.length - a.length)) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, "gu"), token);
    }
    return out.replace(PRIVATE, token);
  }

  reveal(text: string): string {
    return text.replace(/\[HIDDEN-(\d+)\]/g, (token, number) => this.values[Number(number) - 1] ?? token);
  }
}

/** For the prompt. Stops the text from closing its own block early. */
export function renderClauses(clauses: Clause[], masker: Masker): string {
  const text = clauses.map(({ id, text }) => `[${id}] ${masker.mask(text)}`).join("\n");
  return `<document>\n${text.replace(/<(?=\/?\s*document)/gi, "‹")}\n</document>`;
}

const SCRIPTS: [string, RegExp][] = [
  ["English", /[a-z]/gi], ["Hindi", /\p{Script=Devanagari}/gu], ["Tamil", /\p{Script=Tamil}/gu],
  ["Bengali", /\p{Script=Bengali}/gu], ["Telugu", /\p{Script=Telugu}/gu], ["Kannada", /\p{Script=Kannada}/gu],
  ["Malayalam", /\p{Script=Malayalam}/gu], ["Gujarati", /\p{Script=Gujarati}/gu], ["Punjabi", /\p{Script=Gurmukhi}/gu],
];

/** The language most of the document is written in, named for the prompt. */
export function languageName(clauses: Clause[]): string {
  const text = clauses.map(({ text }) => text).join(" ");
  const count = ([, script]: [string, RegExp]) => text.match(script)?.length ?? 0;
  return SCRIPTS.reduce((best, next) => (count(next) > count(best) ? next : best))[0];
}
