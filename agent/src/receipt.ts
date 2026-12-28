import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FormValue } from "./browser.ts";

/** Inside .data, which git ignores, because receipts hold personal details. */
const RECEIPTS = fileURLToPath(new URL("../.data/receipts/", import.meta.url));

export interface Receipt {
  site: string;
  summary: string;
  values: FormValue[];
  time: Date;
}

export function receiptText({ site, summary, values, time }: Receipt): string {
  // One line per field, so a page can't fake extra entries.
  const line = (text: string) => text.replace(/\s+/g, " ").trim();
  return [
    line(summary), "", `Website: ${line(site)}`, `Time: ${time.toLocaleString("en-IN")}`, "",
    ...values.map(({ label, value }) => `${line(label)}: ${line(value) || "-"}`), "",
  ].join("\n");
}

/** Saves a receipt as a plain text file in the given folder and returns its path. */
export async function saveReceipt(receipt: Receipt, folder = RECEIPTS): Promise<string> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, `receipt-${receipt.time.toISOString().replace(/[:.]/g, "-")}.txt`);
  await writeFile(file, receiptText(receipt), { mode: 0o600 });
  return file;
}

/** Saves the receipt privately and opens it in the desktop's text editor (local desktop only). */
export async function openReceipt(receipt: Receipt): Promise<string> {
  const file = await saveReceipt(receipt);
  await new Promise<void>((resolve, reject) => {
    const editor = spawn("gnome-text-editor", ["--new-window", file], { detached: true, stdio: "ignore" });
    editor.once("spawn", () => { editor.unref(); resolve(); });
    editor.once("error", () => reject(new Error(`Saved to ${file}, but the text editor didn't open`)));
  });
  return file;
}

