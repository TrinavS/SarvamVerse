import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { chromium } from "playwright";

export const LEGAL_DIR = join(homedir(), "Documents", "SarvamVerse legal");

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function toHtml(text: string): string {
  const [title = "", ...rest] = text.trim().split("\n");
  const body = rest.join("\n").trim().split(/\n{2,}/).map((part) => `<p>${escape(part).replace(/\n/g, "<br>")}</p>`).join("\n");
  return `<!doctype html><html><meta charset="utf-8"><title>${escape(title)}</title>
<style>body{font:11.5pt/1.55 "Noto Sans","Noto Sans Devanagari","Noto Sans Tamil",sans-serif}h1{font-size:15pt;text-align:center}p{margin:0 0 9pt;break-inside:avoid}</style>
<h1>${escape(title)}</h1>${body}</html>`;
}

/** Saves the text as a PDF and a Word file. Word is left out if LibreOffice can't make it. */
export async function saveDocument(text: string, name: string, folder = LEGAL_DIR): Promise<string[]> {
  const work = await mkdtemp(join(tmpdir(), "sarvamverse-legal-"));
  try {
    const html = toHtml(text);
    const source = join(work, "document.html");
    await writeFile(source, html, { mode: 0o600 });
    const browser = await chromium.launch();
    const pdf = await (async () => {
      const page = await browser.newPage({ javaScriptEnabled: false, offline: true });
      await page.setContent(html);
      return page.pdf({ format: "A4", margin: { top: "20mm", bottom: "20mm", left: "22mm", right: "22mm" } });
    })().finally(() => browser.close());
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const base = join(folder, `${name}-${new Date().toISOString().slice(0, 19).replace(/[:.]/g, "-")}`);
    // "wx" never replaces an existing file.
    await writeFile(`${base}.pdf`, pdf, { mode: 0o600, flag: "wx" });
    const files = [`${base}.pdf`];
    // Its own settings folder, so it works while the user has LibreOffice open.
    await promisify(execFile)("libreoffice", [
      `-env:UserInstallation=${pathToFileURL(join(work, "profile"))}`, "--headless", "--infilter=HTML (StarWriter)",
      "--convert-to", "docx:MS Word 2007 XML", "--outdir", work, source,
    ], { timeout: 60_000 }).then(async () => {
      await copyFile(join(work, "document.docx"), `${base}.docx`);
      files.push(`${base}.docx`);
    }).catch(() => {});
    return files;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
