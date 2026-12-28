import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium, type Browser } from "playwright";
import { launchArgs } from "../browser.ts";
import type { CaseEvent } from "./casefile.ts";
import type { DocLanguage } from "./fields.ts";

export const LEGAL_DIR = join(homedir(), "Documents", "SarvamVerse legal");

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function toHtml(text: string): string {
  const [title = "", ...rest] = text.trim().split("\n");
  const body = rest.join("\n").trim().split(/\n{2,}/).map((part) => `<p>${escape(part).replace(/\n/g, "<br>")}</p>`).join("\n");
  return `<!doctype html><html><meta charset="utf-8"><title>${escape(title)}</title>
<style>body{font:11.5pt/1.55 "Noto Sans","Noto Sans Devanagari","Noto Sans Tamil",sans-serif}h1{font-size:15pt;text-align:center}p{margin:0 0 9pt;break-inside:avoid}</style>
<h1>${escape(title)}</h1>${body}</html>`;
}

const run = promisify(execFile);
const MARGIN = { top: "20mm", bottom: "20mm", left: "22mm", right: "22mm" };

async function printPdf(browser: Browser, html: string): Promise<Buffer> {
  const page = await browser.newPage({ javaScriptEnabled: false, offline: true });
  try {
    await page.setContent(html);
    return await page.pdf({ format: "A4", margin: MARGIN });
  } finally {
    await page.close();
  }
}

/** Its own settings folder, so it works while the user has LibreOffice open. */
const convert = (work: string, source: string, to: string, input: string[] = []) => run("libreoffice", [
  `-env:UserInstallation=${pathToFileURL(join(work, "profile"))}`, "--headless", ...input, "--convert-to", to, "--outdir", work, source,
], {
  timeout: 60_000,
  // Uploaded files are converted here, so LibreOffice gets no secrets and no way out to the network.
  env: { ...process.env, SARVAM_API_KEY: "", INDIANKANOON_TOKEN: "", http_proxy: "http://127.0.0.1:9", https_proxy: "http://127.0.0.1:9" },
});

async function inWorkFolder<T>(job: (work: string) => Promise<T>): Promise<T> {
  const work = await mkdtemp(join(tmpdir(), "sarvamverse-legal-"));
  try {
    return await job(work);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function newFile(folder: string, name: string): Promise<string> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return join(folder, `${name}-${new Date().toISOString().slice(0, 19).replace(/[:.]/g, "-")}`);
}

/** Saves the text as a PDF and a Word file. Word is left out if LibreOffice can't make it. */
export async function saveDocument(text: string, name: string, folder = LEGAL_DIR): Promise<string[]> {
  return inWorkFolder(async (work) => {
    const html = toHtml(text);
    const source = join(work, "document.html");
    await writeFile(source, html, { mode: 0o600 });
    const browser = await chromium.launch({ headless: true, args: launchArgs(true) });
    const pdf = await printPdf(browser, html).finally(() => browser.close());
    const base = await newFile(folder, name);
    // "wx" never replaces an existing file.
    await writeFile(`${base}.pdf`, pdf, { mode: 0o600, flag: "wx" });
    const files = [`${base}.pdf`];
    await convert(work, source, "docx:MS Word 2007 XML", ["--infilter=HTML (StarWriter)"]).then(async () => {
      await copyFile(join(work, "document.docx"), `${base}.docx`);
      files.push(`${base}.docx`);
    }).catch(() => {});
    return files;
  });
}

export async function saveCalendar(text: string, folder = LEGAL_DIR): Promise<string> {
  const file = `${await newFile(folder, "reminders")}.ics`;
  await writeFile(file, text, { mode: 0o600, flag: "wx" });
  return file;
}

export interface CasePart { id: number; name: string; data: Buffer; type: "pdf" | "docx" | "jpg" | "png"; hash: string }
export interface CaseContent { name: string; story: string; events: CaseEvent[]; parts: CasePart[]; language: DocLanguage }

const CASE_WORDS = {
  en: {
    title: "Case file", by: "Prepared for", on: "Prepared on", story: "My account", timeline: "What happened, in order", date: "Date", what: "What happened", proof: "Source",
    unknown: "Date not known", own: "My account", file: "File", files: "Files in this case", none: "No files were added.", print: "Fingerprint (SHA-256)", failed: "This file could not be printed here. Keep the original.",
    note: "This page was prepared with the person's own words and papers. It is not legal advice and has not been submitted anywhere. A court may ask for a certificate for electronic evidence, such as screenshots, so ask a lawyer. Keep the original phone, files and papers.",
  },
  hi: {
    title: "मामले की फ़ाइल", by: "किसके लिए", on: "तैयार करने की तारीख", story: "मेरा बयान", timeline: "क्या-क्या हुआ, क्रम से", date: "तारीख", what: "क्या हुआ", proof: "स्रोत",
    unknown: "तारीख पता नहीं", own: "मेरा बयान", file: "फ़ाइल", files: "इस मामले की फ़ाइलें", none: "कोई फ़ाइल नहीं जोड़ी गई।", print: "फ़िंगरप्रिंट (SHA-256)", failed: "यह फ़ाइल यहाँ नहीं छप सकी। असली फ़ाइल संभालकर रखिए।",
    note: "यह पन्ना व्यक्ति के अपने शब्दों और कागज़ों से बना है। यह कानूनी सलाह नहीं है और कहीं जमा नहीं किया गया है। स्क्रीनशॉट जैसे इलेक्ट्रॉनिक सबूत के लिए अदालत प्रमाणपत्र माँग सकती है, इसलिए वकील से पूछिए। असली फ़ोन, फ़ाइलें और कागज़ संभालकर रखिए।",
  },
};

const page = (body: string) => `<!doctype html><html><meta charset="utf-8">
<style>body{font:11pt/1.5 "Noto Sans","Noto Sans Devanagari","Noto Sans Tamil",sans-serif}h1{font-size:18pt}h2{font-size:13pt;margin:18pt 0 6pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5pt 7pt;text-align:left;vertical-align:top}tr{break-inside:avoid}td:first-child{white-space:nowrap}small{color:#444}.hash{font:7.5pt monospace;overflow-wrap:anywhere}.cover{padding-top:90mm;text-align:center}img{display:block;margin:auto;max-width:100%;max-height:245mm}</style>${body}</html>`;

/** One PDF: the account, the timeline, the list of files, and then every file. */
export async function saveCase({ name, story, events, parts, language }: CaseContent, folder = LEGAL_DIR): Promise<string> {
  const w = CASE_WORDS[language];
  const day = (date: Date, timeZone?: string) => date.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric", timeZone });
  // Counted afresh, because a file may have been removed.
  const number = (id: number) => parts.findIndex((part) => part.id === id) + 1;
  const front = page(`<h1>${w.title}</h1><p>${name ? `${w.by}: ${escape(name)}<br>` : ""}${w.on}: ${day(new Date())}</p>
${story ? `<h2>${w.story}</h2><p>${escape(story).replace(/\n/g, "<br>")}</p>` : ""}
<h2>${w.timeline}</h2><table><tr><th>${w.date}</th><th>${w.what}</th><th>${w.proof}</th></tr>${events.map((event) =>
    `<tr><td>${event.date ? day(new Date(`${event.date}T00:00:00Z`), "UTC") : w.unknown}</td><td>${escape(event.what)}${event.quote && event.quote !== event.what ? `<br><small>“${escape(event.quote)}”</small>` : ""}</td><td>${event.source ? `${w.file} ${number(event.source)}` : w.own}</td></tr>`).join("")}</table>
<h2>${w.files}</h2>${parts.length ? `<ol>${parts.map((part) => `<li>${escape(part.name)}<br><span class="hash">${w.print}: ${part.hash}</span></li>`).join("")}</ol>` : `<p>${w.none}</p>`}
<p><small>${w.note}</small></p>`);
  return inWorkFolder(async (work) => {
    const browser = await chromium.launch({ headless: true, args: launchArgs(true) });
    const pieces: string[] = [];
    const write = async (data: Buffer) => {
      const file = join(work, `piece-${pieces.length}.pdf`);
      await writeFile(file, data, { mode: 0o600 });
      pieces.push(file);
    };
    try {
      await write(await printPdf(browser, front));
      for (const part of parts) {
        const cover = (note = "") => printPdf(browser, page(`<div class="cover"><h1>${w.file} ${number(part.id)}</h1><p>${escape(part.name)}</p><p>${note}</p></div>`));
        const pdf = await toPdf(browser, work, part).catch(() => null);
        await write(await cover(pdf ? "" : w.failed));
        if (pdf) await write(pdf);
      }
    } finally {
      await browser.close();
    }
    const joined = join(work, "case.pdf");
    if (pieces.length === 1) await copyFile(pieces[0]!, joined);
    else await run("pdfunite", [...pieces, joined], { timeout: 60_000 });
    const file = `${await newFile(folder, "case")}.pdf`;
    await writeFile(file, await readFile(joined), { mode: 0o600, flag: "wx" });
    return file;
  });
}

async function toPdf(browser: Browser, work: string, { id, data, type }: CasePart): Promise<Buffer> {
  const source = join(work, `file-${id}.${type}`);
  if (type === "jpg" || type === "png") {
    return printPdf(browser, page(`<img src="data:image/${type === "jpg" ? "jpeg" : "png"};base64,${data.toString("base64")}">`));
  }
  await writeFile(source, data, { mode: 0o600 });
  if (type === "docx") {
    await convert(work, source, "pdf", ["--infilter=MS Word 2007 XML"]);
    return readFile(join(work, `file-${id}.pdf`));
  }
  // A damaged or locked PDF would stop all the others from being joined.
  await run("pdfunite", [source, source, join(work, `test-${id}.pdf`)], { timeout: 30_000 });
  return data;
}
