/** One trusted person to tell when a call looks like a scam. Kept on this computer, inside .data, which git ignores. */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export interface Contact {
  name: string;
  /** Digits with the country code, as wa.me wants them. */
  phone: string;
}

const FILE = fileURLToPath(new URL("../../.data/contact.json", import.meta.url));

export async function loadContact(file = FILE): Promise<Contact | null> {
  return readFile(file, "utf8").then((text) => JSON.parse(text) as Contact, () => null);
}

/** An Indian mobile number without a code gets 91. Anything that isn't a number removes the contact. */
export async function saveContact(name: string, phone: string, file = FILE): Promise<Contact | null> {
  let digits = phone.replace(/[\s()+-]/g, "").replace(/^0(?=\d{10}$)/, "");
  if (/^[6-9]\d{9}$/.test(digits)) digits = `91${digits}`;
  if (!/^\d{11,15}$/.test(digits)) {
    await rm(file, { force: true });
    return null;
  }
  const contact = { name: name.replace(/\p{C}/gu, "").trim().slice(0, 60), phone: digits };
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify(contact), { mode: 0o600 });
  return contact;
}
