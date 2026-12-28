/** Numbers and dates are read by code, never taken on the model's word. */

const WORDS: string[][] = [
  "one two three four five six seven eight nine ten eleven twelve".split(" "),
  "एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह".split(" "),
  "ஒரு இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு".split(" "),
];
const MORE: [string, number][] = [
  ["fifteen", 15], ["twenty", 20], ["thirty", 30], ["forty", 40], ["fifty", 50], ["sixty", 60], ["ninety", 90],
  ["पांच", 5], ["डेढ़", 1.5], ["ढाई", 2.5], ["छः", 6], ["पंद्रह", 15], ["बीस", 20], ["पच्चीस", 25], ["तीस", 30], ["चालीस", 40], ["पचास", 50], ["साठ", 60], ["नब्बे", 90], ["सौ", 100],
  ["இருபது", 20], ["முப்பது", 30], ["ஐம்பது", 50],
];
const VALUES = new Map<string, number>([...WORDS.flatMap((list) => list.map((word, i) => [word, i + 1] as const)), ...MORE].map(([word, value]) => [word.normalize("NFKC"), value]));
const TIMES: [RegExp, number][] = [
  [/^(hundred|सौ|நூறு)$/u, 100], [/^(thousand|हज़ार|हजार|ஆயிரம்)$/u, 1_000],
  [/^(lakhs?|lacs?|लाख|லட்சம்)$/u, 100_000], [/^(crores?|करोड़|கோடி)$/u, 10_000_000],
].map(([word, value]) => [new RegExp((word as RegExp).source.normalize("NFKC"), "u"), value as number]);

const HALF = new RegExp(`^${"साढ़े".normalize("NFKC")}$`, "u");

const tidy = (text: string) => text.normalize("NFKC").toLowerCase()
  .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
  .replace(/(?<=\d),(?=\d)/g, "");

/** Every number written in digits. */
export function digitsIn(text: string): number[] {
  return (tidy(text).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** Digits, number words, and amounts such as "50 हज़ार" or "1.5 lakh". NFKC also splits joined letters: many PDFs write "five" with a single "fi" character. */
export function numbersIn(text: string): Set<number> {
  const found = new Set<number>();
  let last: number | null = null;
  let half = false;
  for (const word of tidy(text).match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? []) {
    const times = TIMES.find(([pattern]) => pattern.test(word))?.[1];
    // "साढ़े तीन" is three and a half.
    if (HALF.test(word)) { half = true; continue; }
    let value: number | undefined = times && last !== null ? Math.round(last * times * 100) / 100 : /^\d/.test(word) ? Number(word) : VALUES.get(word);
    if (half && value !== undefined) value += 0.5;
    half = false;
    if (value !== undefined) found.add(value);
    // "forty-five" is also forty-five, as a law writes it.
    if (value !== undefined && value < 10 && last !== null && last >= 20 && last < 100 && last % 10 === 0) found.add(last + value);
    last = value ?? null;
  }
  return found;
}

const MONTHS: string[][] = [
  "january february march april may june july august september october november december".split(" "),
  "jan feb mar apr may jun jul aug sep oct nov dec".split(" "),
  "जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split(" "),
  "जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितम्बर अक्तूबर नवम्बर दिसम्बर".split(" "),
  "ஜனவரி பிப்ரவரி மார்ச் ஏப்ரல் மே ஜூன் ஜூலை ஆகஸ்ட் செப்டம்பர் அக்டோபர் நவம்பர் டிசம்பர்".split(" "),
].map((list) => list.map((word) => word.normalize("NFKC")));

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && year <= 2200 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

/** The dates that a written date can mean. "03/04/2027" gives two, day first, because that is usual in India. */
export function readDate(written: string): string[] {
  const text = tidy(written);
  const iso = /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(text);
  const plain = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/.exec(text);
  let options: (string | null)[] = [];
  if (iso) options = [isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))];
  else if (plain) options = [isoDate(Number(plain[3]), Number(plain[2]), Number(plain[1])), isoDate(Number(plain[3]), Number(plain[1]), Number(plain[2]))];
  else {
    const words: string[] = text.match(/\d+|[\p{L}\p{M}]+/gu) ?? [];
    const at = words.findIndex((word) => MONTHS.some((list) => list.includes(word)));
    const month = Math.max(...MONTHS.map((list) => list.indexOf(words[at] ?? ""))) + 1;
    const near = words.slice(Math.max(0, at - 2), at + 4).filter((word) => /^\d+$/.test(word)).map(Number);
    const year = near.find((number) => number >= 1900 && number <= 2200);
    const day = near.find((number) => number >= 1 && number <= 31);
    if (at >= 0 && year && day) options = [isoDate(year, month, day)];
  }
  return [...new Set(options.filter((date) => date !== null))];
}

export type Unit = "days" | "weeks" | "months" | "years";

/** Counts from a date. A month after 31 January is the last day of February. */
export function addTime(date: string, amount: number, unit: Unit): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  if (unit === "days" || unit === "weeks") return new Date(Date.UTC(year, month - 1, day + amount * (unit === "weeks" ? 7 : 1))).toISOString().slice(0, 10);
  const months = month - 1 + amount * (unit === "years" ? 12 : 1);
  const last = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(day, last))).toISOString().slice(0, 10);
}

/** Today on the user's own calendar. */
export const todayIso = (now = new Date()) => now.toLocaleDateString("en-CA");
