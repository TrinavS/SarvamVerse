import { numbersIn } from "../src/legal/numbers.ts";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { compareDocuments, diffClauses, markAdded } from "../src/legal/compare.ts";
import { loadContact, saveContact } from "../src/legal/contact.ts";
import { Masker, splitClauses, type LegalDocument } from "../src/legal/document.ts";
import { searchJudgments } from "../src/legal/judgments.ts";
import { readProblem } from "../src/legal/problem.ts";
import { docKind, findMissing } from "../src/legal/protections.ts";
import { corpus, namedSections, rankSections, research, section } from "../src/legal/research.ts";
import { CATEGORIES, plan, type Facts } from "../src/legal/routes.ts";
import { fake } from "./fake-sarvam.ts";

const signal = AbortSignal.timeout(60_000);
const document = (name: string, ...lines: string[]): LegalDocument => ({ name, pages: 1, clauses: splitClauses([lines.join("\n\n")]) });

test("law: the copy of each Act holds the sections the app relies on", () => {
  assert.equal(corpus().acts.length, 8);
  assert.match(section("consumer", "69")!.text, /within two years/);
  assert.match(section("bns", "318")!.text, /cheat/);
  for (const category of CATEGORIES) {
    for (const [act, number] of plan({ category, party: "", amount: 0, date: "", complained: false }, "2026-12-28").law) assert.ok(section(act, number), `${act} ${number}`);
  }
  assert.equal(namedSections("What does section 318 of BNS say?")[0]!.text.includes("section 318"), true);
});

test("law: the search puts the right heading near the top", () => {
  const top = (headings: string[], words: string[], acts: ("consumer" | "rera")[]) => rankSections({ headings, words, acts }).map(({ law }) => law.section);
  assert.ok(top(["Limitation period"], ["limitation", "complaint", "filed", "years"], ["consumer"]).slice(0, 3).includes("69"));
  assert.ok(top(["Return of amount and compensation"], ["promoter", "possession", "refund", "delay"], ["rera"]).slice(0, 3).includes("18"));
});

test("compare: a clause rewritten under the same number is one change", () => {
  const { changes } = diffClauses(document("a", "3. The gym will refund any advance for unused months within 30 days.").clauses, document("b", "3. Advance paid for unused months is not refunded.").clauses);
  assert.deepEqual(changes.map(({ status }) => status), ["changed"]);
});

test("numbers: a law's \"forty-five days\" proves an answer's 45", () => {
  assert.ok(numbersIn("within a period of forty-five days").has(45));
});

test("law: sections are whole, not only their first paragraph", () => {
  assert.match(section("bns", "318")!.text, /seven years/);
  assert.match(section("registration", "17")!.text, /exceeding one year/);
});

test("law: an answer needs a real quote and may not add a number", async () => {
  const good = { found: true, answer: "File within 2 years, under section 69.", sources: [] as object[] };
  const reply = (answer: string) => (prompt: string) => {
    const id = Number(/\[(\d+)\] Consumer Protection Act, 2019, section 69 /.exec(prompt)![1]);
    return { ...good, answer, sources: [{ clause: id, quote: "within two years from the date on which the cause of action has arisen" }] };
  };
  const ask = async (law: (prompt: string) => object) => research(fake({ law_answer: [law, law, law] }).client, "What is section 69 of the Consumer Protection Act?", "en-IN", new Masker(), signal);
  const answer = await ask(reply("File within 2 years."));
  assert.equal(answer.found, true);
  assert.equal(answer.sources[0]!.section, "69");
  assert.equal((await ask(reply("File within 5 years."))).found, false);
  const invented = await ask(() => ({ ...good, sources: [{ clause: 1, quote: "you always get a full refund at once" }] }));
  assert.equal(invented.found, false);
  assert.ok(invented.related.length);
});

test("problem: facts that are not in the story are left blank", async () => {
  const story = "Sharma Traders will not refund Rs 5,000 for a mixer I bought on 5 March 2026.";
  const read = (reply: object) => readProblem(fake({ problem_facts: [reply] }).client, story, new Masker(), signal, "2026-12-28");
  assert.deepEqual(await read({ category: "refund", party: "Sharma Traders", amount: "5000", date: "5 March 2026", complained: false }),
    { category: "refund", party: "Sharma Traders", amount: 5000, date: "2026-03-05", complained: false });
  assert.deepEqual(await read({ category: "nonsense", party: "Gupta", amount: "9000", date: "6 March 2026", complained: false }),
    { category: "other", party: "", amount: 0, date: "", complained: false });
});

test("routes: the forum follows the amount, late cases are flagged, and the 2027 fraud rule depends on the date", () => {
  const facts: Facts = { category: "goods", party: "", amount: 6_000_000, date: "2026-03-05", complained: false };
  const route = plan(facts, "2026-12-28");
  assert.ok(route.steps.some((step) => step.detail[0].includes("goes to the State Commission")));
  assert.equal(route.reminders.at(-1)!.date, "2028-03-05");
  assert.equal(route.warnings.length, 0);
  assert.equal(plan({ ...facts, date: "2023-01-01" }, "2026-12-28").warnings.length, 1);
  const fraud = (date: string) => plan({ ...facts, category: "fraud", date }, "2027-02-01").warnings[0]![0];
  assert.match(fraud("2026-12-31"), /3 working days/);
  assert.match(fraud("2027-01-01"), /5 calendar days/);
});

test("compare: moved clause numbers are not changes, and changed figures are found by code", async () => {
  const before = document("old.pdf", "1. The rent is Rs 10,000 a month.", "2. Either side may end this with 1 month notice.", "3. Pets are allowed in the home.");
  const after = document("new.pdf", "1. A maintenance charge of Rs 900 is payable every quarter by the tenant.", "2. The rent is Rs 12,000 a month.", "3. Either side may end this with 1 month notice.");
  const { changes, same } = diffClauses(before.clauses, after.clauses);
  assert.equal(same, 1);
  assert.deepEqual(changes.map(({ status }) => status).sort(), ["added", "changed", "removed"]);
  const changed = changes.find(({ status }) => status === "changed")!;
  assert.deepEqual(changed.numbers, { before: [10000], after: [12000] });
  assert.equal(markAdded("The rent is Rs 10,000.", "The rent is Rs 12,000.").filter((part) => part.added).map((part) => part.text).join(""), "12,000.");
  const sarvam = fake({ document_compare: [{ changes: [
    { id: changed.id, kind: "money", means: "Rent goes up to Rs 12,000.", effect: "same" },
    { id: changes.find(({ status }) => status === "added")!.id, kind: "money", means: "You pay Rs 1,500.", effect: "worse" },
  ] }] });
  const result = await compareDocuments(sarvam.client, before, after, new Masker(), "en-IN", signal);
  assert.equal(result.changes.find(({ id }) => id === changed.id)!.effect, "unclear", "a changed figure is never just wording");
  assert.equal(result.unexplained, 2, "an explanation with an invented figure is dropped");
});

test("protections: only a real quote counts as present", async () => {
  const lease = document("rent.pdf", "The tenant shall pay rent to the landlord each month.", "The landlord returns the deposit within 30 days.", "The tenant rents the home.");
  assert.equal(docKind(lease), "rent");
  const keys = ["deposit_date", "deductions", "repairs", "entry", "increase", "notice", "disputes"];
  const answer = (prompt: string) => {
    const key = /Protection:\n- (\w+):/.exec(prompt)![1]!;
    return { protections: [{
      key, verdict: key === "deposit_date" || key === "repairs" ? "gives" : "silent", clause: 0,
      quote: key === "deposit_date" ? "returns the deposit within 30 days" : "the landlord does all repairs",
    }] };
  };
  // A protection with a related part is asked about twice.
  const sarvam = fake({ document_protections: Array(14).fill(answer) });
  const result = await findMissing(sarvam.client, lease, new Masker(), signal);
  assert.equal(result.checked, 7);
  assert.equal(result.missing.length, 6);
});

test("masking: marked names and addresses are hidden everywhere and put back", () => {
  const masker = new Masker();
  const text = "Between Shri Ramesh Kumar, residing at 12 MG Road, Pune (the landlord). Ramesh Kumar will sign.";
  const hidden = masker.mask(text);
  assert.ok(!hidden.includes("Ramesh") && !hidden.includes("MG Road"), hidden);
  assert.equal(masker.reveal(hidden), text);
  assert.equal(masker.mask("The tenant pays Rs 5,000."), "The tenant pays Rs 5,000.");
});

test("trusted person: a mobile number gets the country code, and anything else removes them", async () => {
  const folder = await mkdtemp(join(tmpdir(), "contact-test-"));
  try {
    const file = join(folder, "contact.json");
    assert.deepEqual(await saveContact("Asha", "98765 43210", file), { name: "Asha", phone: "919876543210" });
    assert.equal((await loadContact(file))!.name, "Asha");
    assert.equal(await saveContact("", "", file), null);
    assert.equal(await loadContact(file), null);
  } finally {
    await rm(folder, { recursive: true });
  }
});

test("judgments: the token goes in the header and only the question in the address", async () => {
  const fetchFn = (async (url: string, init: RequestInit) => {
    assert.equal(init.method, "POST");
    assert.equal((init.headers as Record<string, string>).Authorization, "Token secret");
    assert.match(url, /^https:\/\/api\.indiankanoon\.org\/search\/\?formInput=deposit/);
    return Response.json({ docs: [{ tid: 5, title: "A <b>v</b> B", docsource: "Supreme Court", publishdate: "2020-01-01", headline: "the <b>deposit</b>" }] });
  }) as typeof fetch;
  assert.deepEqual(await searchJudgments("deposit", "secret", signal, fetchFn),
    [{ title: "A v B", court: "Supreme Court", date: "2020-01-01", snippet: "the deposit", url: "https://indiankanoon.org/doc/5/" }]);
});
