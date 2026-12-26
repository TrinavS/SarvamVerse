import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { CaseFile, sortEvents } from "../src/legal/casefile.ts";
import { calendar, findDeadlines, setDate, timesIn } from "../src/legal/deadlines.ts";
import { DocumentError, Masker, type LegalDocument } from "../src/legal/document.ts";
import { draftText } from "../src/legal/draft.ts";
import { saveCase } from "../src/legal/files.ts";
import { checkNotice } from "../src/legal/notice.ts";
import { addTime, numbersIn, readDate } from "../src/legal/numbers.ts";
import { findTraps } from "../src/legal/traps.ts";
import { calculate, workOut } from "../src/legal/whatif.ts";
import { fake } from "./fake-sarvam.ts";

const signal = AbortSignal.timeout(60_000);
const POLICY = fileURLToPath(new URL("../samples/policy.pdf", import.meta.url));
const paper = (...texts: string[]): LegalDocument => ({ name: "paper", pages: 1, clauses: texts.map((text, i) => ({ id: i + 1, page: 1, text })) });

test("numbers and dates are read in English, Hindi and Tamil", () => {
  const has = (text: string, ...wanted: number[]) => wanted.forEach((number) => assert.ok(numbersIn(text).has(number), `${text}: ${number}`));
  has("₹1,50,000 और 50 हज़ार", 150_000, 50_000);
  has("डेढ़ नहीं, 1.5 lakh for five years", 150_000, 5);
  has("डेढ़ लाख, ढाई हज़ार, साढ़े तीन लाख", 150_000, 2_500, 350_000);
  has("तीन साल बाद, மூன்று ஆண்டுகள்", 3);
  assert.ok(!numbersIn("Rs 5,000").has(50_000));
  assert.deepEqual(readDate("5th March 2027"), ["2027-03-05"]);
  assert.deepEqual(readDate("March 5, 2027"), ["2027-03-05"]);
  assert.deepEqual(readDate("५ मार्च २०२७"), ["2027-03-05"]);
  assert.deepEqual(readDate("03/04/2027"), ["2027-04-03", "2027-03-04"]);
  assert.deepEqual(readDate("25/04/2027"), ["2027-04-25"]);
  assert.deepEqual(readDate("04.04.2027"), ["2027-04-04"]);
  assert.deepEqual([readDate("31 February 2027"), readDate("next March"), readDate("soon")], [[], [], []]);
});

test("time is counted across month ends and leap years", () => {
  assert.equal(addTime("2027-01-31", 1, "months"), "2027-02-28");
  assert.equal(addTime("2028-01-31", 1, "months"), "2028-02-29");
  assert.equal(addTime("2028-02-29", 1, "years"), "2029-02-28");
  assert.equal(addTime("2026-12-20", 30, "days"), "2027-01-19");
  assert.equal(addTime("2027-03-31", -1, "months"), "2027-02-28");
  assert.equal(addTime("2027-01-05", -2, "weeks"), "2026-12-22");
});

test("a trap needs a real quote, and ordinary terms are left out", async () => {
  const lease = paper("The landlord may change the rent at any time without notice.", "Either side may end this agreement with one month's notice.", "Late rent costs Rs 500 for every single day of delay.", "Signed by both");
  const judge = (clause: number, trap: string, quote: string, extra: object = {}) => ({ clause, trap, quote, means: "They can raise the rent.", favours: "other side", harsh: true, ask: "Ask for a fixed rent.", ...extra });
  const all = [
    judge(3, "short_time", "Late rent is free", { means: "You could owe Rs 15,000 a month." }), judge(1, "changes", "may change the rent at any time"),
    judge(2, "one_sided_exit", "Either side may end this agreement", { favours: "both", harsh: false }),
  ];
  const sarvam = fake({ document_traps: [{ clauses: all }, { clauses: all.slice(1) }, { clauses: [] }] });
  const run = () => findTraps(sarvam.client, lease, new Masker(), "en-IN", signal);
  const { traps, unread } = await run();
  assert.deepEqual(traps.map(({ trap, means, quote }) => [trap, means, quote]), [
    ["changes", "They can raise the rent.", "may change the rent at any time"], ["short_time", "", lease.clauses[2]!.text],
  ], "serious first, a false quote becomes the real clause, and no invented figure");
  assert.equal(unread, 0);
  assert.equal((await run()).unread, 1, "a skipped clause is reported");
  await assert.rejects(run(), "an empty reply is not a clean document");
  await assert.rejects(run(), "and neither is a failed call");
});

const RULE = [{ clause: 1, page: 1, quote: "30% of the total premiums paid is payable after 3 years" }];
const from = (source: string, value: string, unit: string) => ({ from: source, value, unit });
const step = (op: string, first: object, second: object, label = "") => ({ op, first, second, label });

test("sums are done by code, using only proven figures and units that fit", () => {
  const [premium, years, rate] = [from("person", "50000", "rupees"), from("person", "3", "years"), from("document", "30", "percent")];
  const steps = [step("multiply", premium, years, "Premiums paid"), step("percent", rate, from("step", "1", "rupees"), "You get back")];
  assert.deepEqual(calculate(steps, RULE, "मैं साल में 50 हज़ार देता हूँ, तीन साल बाद?"),
    { steps: ["Premiums paid: ₹50,000 × 3 years = ₹1,50,000", "You get back: 30% × ₹1,50,000 = ₹45,000"], result: "₹45,000" });
  assert.equal(calculate(steps, RULE, "after 3 years?"), null, "the premium was never said");
  assert.equal(calculate([step("percent", from("document", "40", "percent"), premium)], RULE, "50000"), null, "40% isn't in the document");
  assert.equal(calculate([step("add", premium, years)], RULE, "50000 for 3 years"), null, "rupees can't be added to years");
  assert.equal(calculate([step("subtract", years, from("step", "1", "years"))], RULE, "3 years"), null, "a step can't use itself");
  assert.equal(calculate([step("add", from("calendar", "9", "days"), years)], RULE, "3"), null, "only real calendar figures");
});

test("a missing figure is asked for, and an unclear rule gives no number", async () => {
  const policy = paper("30% of the total premiums paid is payable after 3 years.");
  const reply = (extra: object) => ({ other_question: false, sources: [{ clause: 1, quote: "30% of the total premiums paid" }], missing: "", steps: [], ...extra });
  const sarvam = fake({ document_sum: [
    reply({ missing: "What is your yearly premium?" }), reply({ steps: [step("add", from("document", "99", "percent"), from("document", "99", "percent"))] }), reply({ other_question: true }),
    reply({ sources: [{ clause: 1, quote: "all of it is payable" }] }),
  ] });
  const ask = async (...words: string[]) => workOut(sarvam.client, policy, policy.clauses, new Masker(), words, "en-IN", signal);
  assert.deepEqual(await ask("If I stop?"), { type: "ask", question: "What is your yearly premium?" });
  assert.equal((await ask("If I stop?")).type, "unclear");
  assert.equal((await ask("If I stop?", "Who is the nominee?")).type, "other");
  assert.deepEqual(await ask("If I stop?"), { type: "unclear", sources: [] });
});

test("only the ticked points reach the letter, and it accuses nobody", () => {
  const values = { name: "Asha", to: "Suraksha Life", about: "Policy", talkedOn: "2026-12-26", days: "7" };
  const points = [{ claim: "I pay for 5 years.", quote: "payable every year for 10 years", page: 2 }, { claim: "A free gift.", quote: "", page: null }];
  const letter = draftText("confirm", values, "en", new Date(2026, 11, 26), points);
  assert.match(letter, /1\. My understanding of our conversation: I pay for 5 years\.\nThe document says \(page 2\): "payable every year for 10 years"/);
  assert.match(letter, /2\. .*A free gift\.\nI could not find this in the document\./);
  assert.match(letter, /26 December 2026/);
  assert.ok(!draftText("confirm", values, "hi", new Date(), points.slice(0, 1)).includes("free gift"));
  assert.ok(!/undefined|you said|lied/i.test(letter));
});

test("every date and time limit is found by code", () => {
  const seen = (text: string) => timesIn(paper(text).clauses).map(({ text, amount, unit }) => (unit ? `${amount} ${unit}` : amount ? `day ${amount}` : text));
  assert.deepEqual(seen("Appear on 18 February 2027 at 11:00 am, and reply within 30 days of this summons."), ["18 February 2027", "30 days"]);
  assert.deepEqual(seen("Object sixty (60) days before 31st March, 2028 or 01.04.2028."), ["60 days", "31st March, 2028", "01.04.2028"]);
  assert.deepEqual(seen("Rent is due by the 5th of each month, with one month's notice, for a term of 11-month."), ["day 5", "1 months", "11 months"]);
  assert.deepEqual(seen("30 दिनों के भीतर जवाब दें। 5 मार्च 2027 तक भुगतान करें। दो महीने का नोटिस। हर महीने की 5 तारीख।"), ["30 days", "5 मार्च 2027", "2 months", "day 5"]);
  assert.deepEqual(seen("15 நாட்களுக்குள் பதிலளிக்கவும். 5 மார்ச் 2027."), ["15 days", "5 மார்ச் 2027"]);
  assert.deepEqual(seen("Some days are long. Call 9000000001. Rs 5,000 may be paid."), []);
  assert.equal(timesIn(paper("First part ends here. Pay by 05.03.2027 at the office. Then rest.").clauses)[0]!.quote, "Pay by 05.03.2027 at the office.");
});

test("deadlines are worked out by code, and open questions go to the user", async () => {
  const document = paper("Pay by 5 March 2027. Reply by 03/04/2027.", "Return it within 30 days of delivery.", "The lease ends on 31 March 2027. Give 1 month notice before the end.", "Rent is due by the 5th of each month.");
  const act = (number: number, extra: object = {}) => ({ number, about: "", must_act: true, what: "Do it", event: "", before: false, event_date: "", ...extra });
  const times = [
    act(1), act(2, { what: "Reply by 9 May" }), act(3, { event: "delivery" }), act(4, { must_act: false }),
    act(5, { event: "the end", before: true, event_date: "31 March 2027" }), act(6),
  ];
  const sarvam = fake({ document_deadlines: [{ times }, { times: times.slice(1) }] });
  const run = () => findDeadlines(sarvam.client, document, new Masker(), "en-IN", signal, "2026-12-26");
  const { deadlines: found, unread } = await run();
  assert.equal(unread, 0);
  assert.equal((await run()).unread, 1, "a date the model skips is reported");
  await assert.rejects(run(), "a failed check is not an empty list");
  assert.deepEqual(found.map(({ date }) => date), ["2027-03-05", null, null, "2027-02-28", "2027-01-05"]);
  assert.equal(found[1]!.what, "Reply by 03/04/2027.", "an invented date is replaced by the document's words");
  assert.deepEqual(found[1]!.options, ["2027-04-03", "2027-03-04"]);
  assert.equal(setDate(found[1]!, "2027-03-04").date, "2027-03-04");
  assert.equal(setDate(found[1]!, "2027-08-08").date, null, "not one of the two meanings");
  assert.equal(setDate(found[2]!, "2027-01-31").date, "2027-03-02");
  assert.equal(setDate(found[2]!, "nonsense").date, null);

  const file = calendar(found, "Lease; copy, 2", new Date("2026-12-26T10:00:00Z"));
  assert.equal(file.match(/BEGIN:VEVENT/g)!.length, 3, "nothing without a date");
  assert.match(file, /DTSTART;VALUE=DATE:20270305\r\nDTEND;VALUE=DATE:20270306/);
  assert.match(file, /RRULE:FREQ=MONTHLY;BYMONTHDAY=5/);
  assert.match(file, /Lease\\; copy\\, 2/);
  assert.equal(file.match(/BEGIN:VALARM/g)!.length, 6);
  const hindi = calendar([{ ...found[0]!, what: "किराया चुकाने की आख़िरी तारीख ".repeat(6) }], "x");
  assert.ok(hindi.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
});

const noticeReply = (kind: string, sender: string, signs: object[] = [], wants: object[] = []) => ({ kind, sender: { clause: 1, quote: sender }, signs, wants });

test("a notice is never called real, and code catches what the model can't see", async () => {
  const fraud = paper("Cyber Crime Cell, Mumbai. Notice under Section 35 of BNSS.", "Pay Rs 50,000 to cyber.cell@okaxis now to stop your arrest.", "Contact: cybercell.mumbai@gmail.com");
  const court = paper("In the Court of the Civil Judge, Pune.", "Appear on 12 March 2027 at 10:30 am.");
  const sarvam = fake({ notice_check: [
    noticeReply("police", "Cyber Crime Cell, Mumbai", [{ sign: "pay_or_arrest", clause: 2, quote: "to stop your arrest" }, { sign: "codes", clause: 2, quote: "Tell us your OTP" }]),
    noticeReply("court", "In the Court of the Civil Judge", [], [{ clause: 1, quote: "Civil Judge, Pune", text: "Go to court on 12 March 2027." }, { clause: 2, quote: "Appear on 12 March 2007", text: "Go to court on 14 March 2007." }]),
    noticeReply("other", "Cyber Crime Cell, Mumbai"),
  ] });
  const check = (document: LegalDocument, arrived: "whatsapp" | "hand") => checkNotice(sarvam.client, document, new Masker(), arrived, "en-IN", signal);
  const bad = await check(fraud, "whatsapp");
  assert.equal(bad.level, "strong");
  assert.deepEqual(bad.signs.map(({ sign }) => sign), ["pay_or_arrest", "free_email", "electronic_police"], "the OTP sign had no real quote");
  assert.ok(!sarvam.prompts[0]!.includes("gmail.com"), "addresses stay on this computer");
  const plain = await check(court, "hand");
  assert.deepEqual([plain.level, plain.signs], ["unknown", []]);
  assert.deepEqual(plain.wants.map(({ clause, text }) => [clause, text]), [[2, "Go to court on 12 March 2027."]], "the right part is found, and the wrong date never shown");
  assert.deepEqual((await check(fraud, "hand")).signs.map(({ sign }) => sign), ["free_email"], "section 35 is normal on paper");
});

test("every event in a case has a source, and unclear dates stay empty", async () => {
  const pdf = await readFile(POLICY);
  // A picture that is only added, never read.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const event = (source: number, quote: string, what: string, date = "") => ({ source, clause: 0, quote, what, date });
  const sarvam = fake({ case_events: [{ events: [
    event(0, "The agent called me again", "The agent called again."), event(0, "I paid Rs 50,000 on 5 March 2026", "Paid Rs 50,000.", "5 March 2026"),
    event(0, "He came home on 03/04/2025", "The agent visited.", "03/04/2025"), event(0, "I paid Rs 50,000 on 5 March 2026", "Repeated.", "5 March 2026"),
    event(1, "He threatened me", "Not in this file."), event(9, "I paid Rs 50,000", "No such file."),
    event(0, "The agent called me again", "He called on 9 June.", "9 June 2026"),
  ] }] });
  const file = new CaseFile();
  file.tell("I paid Rs 50,000 on 5 March 2026. He came home on 03/04/2025.");
  file.tell("The agent called me again.");
  await file.add(pdf, "policy.pdf", "no", sarvam.client, signal);
  await assert.rejects(file.add(png, "chat.png", "no", sarvam.client, signal), (error) => error instanceof DocumentError && error.problem === "scan");
  await file.add(png, "chat.png", "skip", sarvam.client, signal);
  assert.ok(sarvam.paths.every((path) => !path.includes("parse")), "the picture was not sent");
  await file.build(sarvam.client, new Masker(), "en-IN", signal);
  assert.deepEqual(file.events!.map(({ date, what, source }) => [date, what, source]),
    [["2026-03-05", "Paid Rs 50,000.", 0], ["", "The agent called again.", 0], ["", "The agent visited.", 0]]);
  file.edit(file.story, [...file.events!, { date: "tomorrow", what: "Typed <b>by me</b>", source: 0, quote: "" }, { date: "", what: "Bad source", source: 7, quote: "" }]);
  assert.deepEqual(file.events!.slice(3), [{ date: "", what: "Typed <b>by me</b>", source: 0, quote: "" }]);
  assert.deepEqual(sortEvents([{ date: "", what: "b", source: 0, quote: "" }, { date: "2026-01-01", what: "a", source: 0, quote: "" }]).map(({ what }) => what), ["a", "b"]);

  const folder = await mkdtemp(join(tmpdir(), "case-test-"));
  try {
    const parts = [...file.parts(), { ...file.parts()[0]!, id: 8, name: "broken.pdf", data: Buffer.from("%PDF-1.4 broken") }];
    const saved = await saveCase({ name: "Asha", story: file.story, events: file.events!, parts, language: "en" }, folder);
    assert.equal((await stat(saved)).mode & 0o777, 0o600);
    const text = execFileSync("pdftotext", ["-layout", saved, "-"], { encoding: "utf8" });
    for (const wanted of ["5 March 2026", "Date not known", "Typed <b>by me</b>", "File 2", "chat.png", "This file could not be printed here", "certificate", file.parts()[0]!.hash.slice(0, 20)]) assert.ok(text.includes(wanted), wanted);
  } finally {
    await rm(folder, { recursive: true });
  }
});
