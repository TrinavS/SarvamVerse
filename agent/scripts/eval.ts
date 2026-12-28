/**
 * Tries legal research, problem reading, comparison and missing protections on made-up inputs, with the real Sarvam API.
 * It uses your key and costs money. The legal questions and the comparison were later used to tune the code,
 * so they now flatter it. Add new inputs before trusting a result.
 */
import { loadApiKey } from "../src/config.ts";
import { compareDocuments } from "../src/legal/compare.ts";
import { Masker, splitClauses, type LegalDocument } from "../src/legal/document.ts";
import { readProblem } from "../src/legal/problem.ts";
import { findMissing } from "../src/legal/protections.ts";
import { research } from "../src/legal/research.ts";
import { SarvamClient } from "../src/sarvam.ts";

const client = new SarvamClient(loadApiKey());
const signal = () => AbortSignal.timeout(180_000);
const document = (name: string, ...lines: string[]): LegalDocument => ({ name, pages: 1, clauses: splitClauses([lines.join("\n\n")]) });

/** The sections that should be quoted. An empty list means no answer should be given. */
const QUESTIONS: [string, string, string[]][] = [
  ["How much time do I have to file a consumer complaint?", "en-IN", ["69"]],
  ["कोई खुद को पुलिस अफ़सर बताकर धोखा दे तो कानून क्या कहता है?", "hi-IN", ["204", "319", "318"]],
  ["வீடு கட்டித் தருவதில் தாமதம் ஆனால் பணத்தைத் திரும்பப் பெற முடியுமா?", "ta-IN", ["18"]],
  ["What is the speed limit for a car on a national highway?", "en-IN", []],
];
for (const [question, language, wanted] of QUESTIONS) {
  const answer = await research(client, question, language, new Masker(), signal()).catch((error: Error) => error.message);
  if (typeof answer === "string") { console.log("FAIL research", question, answer); continue; }
  const got = answer.sources.map(({ section }) => section);
  const passed = wanted.length ? answer.found && got.some((section) => wanted.includes(section)) : !answer.found;
  console.log(passed ? "PASS" : "FAIL", "research", question, "→", answer.found ? `sections ${got}: ${answer.text}` : `not found; related ${answer.related.map((item) => item.section)}`);
}

const STORIES: [string, string, number, string][] = [
  ["मेरी बीमा कंपनी ने 12 अगस्त 2026 को मेरा ₹80,000 का अस्पताल का दावा ठुकरा दिया।", "insurance", 80_000, "2026-08-12"],
  ["Someone took Rs 23,500 from my account by UPI on 20 December 2026 without my permission.", "fraud", 23_500, "2026-12-20"],
];
for (const [story, category, amount, date] of STORIES) {
  const facts = await readProblem(client, story, new Masker(), signal()).catch((error: Error) => error.message);
  const passed = typeof facts !== "string" && facts.category === category && facts.amount === amount && facts.date === date;
  console.log(passed ? "PASS" : "FAIL", "problem", story, "→", JSON.stringify(facts));
}

const before = document("gym-old.pdf",
  "1. The member pays a fee of Rs 1,500 each month.", "2. The member may cancel at any time with 15 days notice.",
  "3. The gym will refund any advance for unused months within 30 days.", "4. The gym is open from 6 am to 10 pm.");
const after = document("gym-new.pdf",
  "1. The member pays a fee of Rs 1,500 each month.", "2. The member may cancel only after 12 months, with 60 days notice.",
  "3. Advance paid for unused months is not refunded.", "4. The gym is open from 6 am to 10 pm.", "5. A late payment attracts a charge of Rs 100 per day.");
const comparison = await compareDocuments(client, before, after, new Masker(), "en-IN", signal());
const worse = comparison.changes.filter(({ effect }) => effect === "worse").length;
console.log(worse === 3 && comparison.changes.length === 3 ? "PASS" : "FAIL", "compare", `${comparison.changes.length} changes, ${worse} worse`);
for (const change of comparison.changes) console.log("     ", change.status, change.effect, change.means);

const lease = document("flat-rent.pdf",
  "This rent agreement is between the landlord and the tenant for a flat.", "The tenant shall pay a monthly rent of Rs 14,000 and a security deposit of Rs 42,000.",
  "Major and structural repairs are the responsibility of the landlord.", "The landlord may enter the flat at any time without informing the tenant.",
  "Either side may end the agreement with two months written notice.");
const missing = await findMissing(client, lease, new Masker(), signal());
const titles = missing.missing.map(({ title }) => title[0]);
const right = titles.includes("A date for returning the deposit") && titles.includes("Notice before the owner visits") && !titles.includes("Who does major repairs") && !titles.includes("A notice period that applies to both sides");
console.log(right ? "PASS" : "FAIL", "protections", missing.kind, titles.join("; "));
