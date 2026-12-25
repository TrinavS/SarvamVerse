import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { askDocument } from "../src/legal/answer.ts";
import { DocumentError, findQuote, Masker, readDocument, splitClauses, type LegalDocument } from "../src/legal/document.ts";
import { draftText, extractValues } from "../src/legal/draft.ts";
import { cleanValue, FORMS, missingFields } from "../src/legal/fields.ts";
import { checkClaims } from "../src/legal/listen.ts";
import { findSigns, looksLikeScam } from "../src/legal/scam.ts";
import { fake } from "./fake-sarvam.ts";

const POLICY = fileURLToPath(new URL("../samples/policy.pdf", import.meta.url));
const signal = AbortSignal.timeout(60_000);

let policy: LegalDocument;
before(async () => {
  policy = await readDocument(await readFile(POLICY), "policy.pdf", { client: fake({}).client, allowUpload: false, signal });
});

test("a typed PDF is read on this computer and split into its clauses", () => {
  assert.equal(policy.pages, 2);
  assert.ok(policy.clauses.some(({ text }) => text.startsWith("4.2 The policy acquires a surrender value") && text.endsWith("nothing is payable.")));
  assert.ok(policy.clauses.every(({ text }) => (text.match(/\b\d\.\d /g) ?? []).length <= 1), "clauses are not merged");
});

test("headings join their text, and clauses carry on across pages", () => {
  const clauses = splitClauses(["Notice\nEither side may give notice of one", "month in writing.\n\n1. Rent is due on day 5.\n2. Pets are allowed."]);
  assert.deepEqual(clauses.map(({ text }) => text), [
    "Notice Either side may give notice of one month in writing.", "1. Rent is due on day 5.", "2. Pets are allowed.",
  ]);
});

test("only real quotes count, whatever clause the model names", () => {
  const { clauses } = policy;
  assert.match(findQuote(clauses, "the annual premium is rs 50000", 99)!.text, /^1\.1/);
  assert.match(findQuote(clauses, "surrender value … nothing is payable")!.text, /^4\.2/);
  assert.equal(findQuote(clauses, "The annual premium is Rs 5,000"), null);
  assert.equal(findQuote(clauses, "interest rate of 95% a year"), null, "9.5 is not 95");
  assert.equal(findQuote(clauses, "at an interest rate of 9"), null, "9 is not 9.5");
  assert.equal(findQuote(clauses, "Rs"), null);
});

test("ID, phone and account numbers are hidden, but money and dates are not", () => {
  const masker = new Masker();
  const text = "Aadhaar 2345 6789 0123, PAN ABCDE1234F, call +91 98765 43210, a/c 123456789012345, me@okbank. Pay Rs 1000000000 or ₹50,00,000 by 01-01-2027.";
  const hidden = masker.mask(text);
  for (const secret of ["2345", "ABCDE1234F", "98765", "123456789012345", "okbank"]) assert.ok(!hidden.includes(secret), secret);
  assert.match(hidden, /Rs 1000000000 or ₹50,00,000 by 01-01-2027/);
  assert.equal(masker.reveal(hidden), text);
  assert.equal(masker.reveal("[HIDDEN-99]"), "[HIDDEN-99]");
});

test("scans need a yes before they are sent, and other files are refused", async () => {
  const problem = async (data: Buffer, allowUpload = false) => {
    const sarvam = fake({}, ["1. Rent is <b>Rs 9,000</b>.\n<table><tr><td>Deposit</td><td>Rs 20,000</td></tr></table>"]);
    try {
      const document = await readDocument(data, "x\u0000.png", { client: sarvam.client, allowUpload, signal });
      return document.clauses.map(({ text }) => text);
    } catch (error) {
      assert.ok(error instanceof DocumentError, String(error));
      assert.deepEqual(sarvam.paths, [], "nothing was sent");
      return error.problem;
    }
  };
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]);
  assert.equal(await problem(png), "scan");
  assert.deepEqual(await problem(png, true), ["1. Rent is Rs 9,000. Deposit | Rs 20,000"]);
  assert.equal(await problem(Buffer.from("#!/bin/sh"), true), "type");
  assert.equal(await problem(Buffer.from("%PDF-1.7 broken"), true), "type");
  assert.equal(await problem(Buffer.alloc(20 * 1024 * 1024 + 1), true), "size");
});

test("an answer without a real quote becomes 'not found', and hidden numbers stay hidden", async () => {
  const invented = { meaning: "", found: true, answer: "Yes, tax is free.", sources: [{ clause: 4, quote: "All tax is free of charge" }] };
  const real = { meaning: "", found: true, answer: "Call [HIDDEN-1].", sources: [{ clause: 1, quote: "Sunita Verma, mobile [HIDDEN-1]" }] };
  const sarvam = fake({ document_answer: [invented, real] });
  const masker = new Masker();
  const ask = () => askDocument(sarvam.client, policy, masker, "My Aadhaar is 2345 6789 0123?", "en-IN", [], signal);
  assert.deepEqual(await ask(), { found: false, text: "", sources: [] });
  const answer = await ask();
  assert.equal(answer.text, "Call 9000000001.");
  assert.match(answer.sources[0]!.quote, /9000000001/);
  assert.ok(sarvam.prompts.every((prompt) => !prompt.includes("9000000001") && !prompt.includes("6789")));
});

const claim = (line: number, verdict: string, quote: string, note = "note", same_subject = true) =>
  ({ line, meaning: `meaning ${line}`, same_subject, quote, clause: 0, verdict, claim: "claim", note });

test("nobody is accused without the words on paper, and nothing unproven passes as checked", async () => {
  // Live lines keep their own numbers, but the model always sees 1, 2, 3.
  const lines = [11, 12, 13, 14, 15, 16, 17].map((id) => ({ id, text: `line ${id}` }));
  const hospital = "does not cover hospital bills";
  const sarvam = fake({ claim_check: [
    { claims: [
      claim(1, "contradicts", "payable every year for 10 years"), claim(2, "contradicts", "words the model made up"),
      claim(3, "not_written", ""), claim(4, "not_written", ""), claim(5, "no_claim", ""), claim(77, "contradicts", "for 10 years"),
      claim(6, "contradicts", hospital, "note", false), // Line 7 is left out by the model.
    ] },
    (prompt) => {
      assert.match(prompt, /1: meaning 2\n2: meaning 3\n3: meaning 4\n4: meaning 6\n5: line 17/);
      return { claims: [
        claim(1, "contradicts", "also made up"), claim(2, "contradicts", hospital), claim(3, "not_written", ""),
        claim(4, "contradicts", hospital, "note", false), claim(5, "agrees", "The policy term is 15 years"),
      ] };
    },
  ] });
  const { checks, unchecked } = await checkClaims(sarvam.client, policy, new Masker(), lines, [], "hi-IN", signal);
  assert.deepEqual(checks.map(({ line, verdict }) => [line, verdict]), [
    [11, "contradicts"], [13, "contradicts"], [14, "not_written"], [17, "agrees"],
  ]);
  assert.deepEqual(unchecked, [12, 16]);
});

test("scam signs are heard in Hindi, Tamil, English and romanised Hindi", () => {
  const scams = [
    "मैं सीबीआई से बोल रहा हूँ। आपके नाम पर केस दर्ज है। फ़ोन मत काटिए। पैसे ट्रांसफर कीजिए।",
    "நான் போலீஸ். உங்கள் மீது வழக்கு உள்ளது. யாரிடமும் சொல்லக்கூடாது. பணத்தை அனுப்புங்கள்.",
    "This is the CBI. You are under arrest. Do not disconnect. Transfer the money now.",
  ];
  for (const text of scams) assert.ok(looksLikeScam(findSigns(text)), text);
  for (const text of ["Your premium is due on the 5th.", "कल दूध लाना है", "நாளை வருகிறேன்"]) assert.deepEqual(findSigns(text), [], text);
});

test("form answers are checked, and drafts hold only the given facts", async () => {
  const field = (key: string) => FORMS.rent.fields.find((item) => item.key === key)!;
  assert.equal(cleanValue(field("rent"), "Rs. 15,000/-"), "15000");
  assert.equal(cleanValue(field("rent"), "about 15"), null);
  assert.equal(cleanValue(field("start"), "05/01/2027"), "2027-01-05");
  assert.equal(cleanValue(field("start"), "2027-02-31"), null);
  assert.equal(cleanValue(field("notice"), "0"), null);
  const sarvam = fake({ form_values: [{ values: [
    { key: "rent", value: "15000" }, { key: "start", value: "soon" }, { key: "landlordAddress", value: "Call [HIDDEN-1]" },
  ] }] });
  const found = await extractValues(sarvam.client, "rent", {}, undefined, "fifteen thousand, 9876543210", "en", new Masker(), signal);
  assert.deepEqual(found, { rent: "15000", landlordAddress: "Call 9876543210" });
  for (const kind of ["rent", "deposit", "consumer", "report"] as const) {
    const values = Object.fromEntries(FORMS[kind].fields.map(({ key, type }) => [key, type === "date" ? "2027-01-05" : type === "money" ? "150000" : type === "number" ? "11" : `<${key}>`]));
    for (const language of ["en", "hi"] as const) {
      const text = draftText(kind, values, language, new Date(2026, 11, 26));
      assert.doesNotMatch(text, /undefined|null|NaN|Invalid/);
      for (const { key, type } of FORMS[kind].fields) if (type === "text" || type === "long") assert.ok(text.includes(`<${key}>`), `${kind} ${language} ${key}`);
      assert.match(text, /₹1,50,000/);
    }
  }
  assert.ok(missingFields("report", {}).every(({ required }) => required));
});
