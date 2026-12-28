import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import { WebSocketServer, type WebSocket } from "ws";
import type { Desktop } from "../src/desktop.ts";
import { readDocument } from "../src/legal/document.ts";
import { startServer } from "../src/server.ts";
import { fake } from "./fake-sarvam.ts";

// The legal screens in a real browser, with stand-ins for every Sarvam service.
const POLICY = fileURLToPath(new URL("../samples/policy.pdf", import.meta.url));
const signal = AbortSignal.timeout(60_000);
const claim = (line: number, verdict: string, quote: string, note = "note") =>
  ({ line, meaning: "meaning", same_subject: true, quote, clause: 0, verdict, claim: "claim", note });

const work = await mkdtemp(join(tmpdir(), "legal-test-"));
let chrome: Browser;
let live: WebSocketServer;
let liveUrl = "";
let connections: { socket: WebSocket; bytes: number }[] = [];
before(async () => {
  chrome = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  live = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((resolve) => live.once("listening", resolve));
  liveUrl = `ws://127.0.0.1:${(live.address() as AddressInfo).port}`;
  live.on("connection", (socket, request) => {
    assert.equal(request.headers["api-subscription-key"], "test");
    const connection = { socket, bytes: 0 };
    connections.push(connection);
    socket.send(JSON.stringify({ event: "session.begin" }));
    socket.on("message", (data, isBinary) => {
      if (isBinary) connection.bytes += (data as Buffer).length;
      else if (JSON.parse(String(data)).event === "end") socket.send(JSON.stringify({ event: "session.end" }));
    });
  });
});
after(async () => {
  await chrome.close();
  live.close();
  await rm(work, { recursive: true });
});

async function withApp(sarvam: ReturnType<typeof fake>, run: (page: Page, launched: string[][]) => Promise<void>) {
  connections = [];
  const launched: string[][] = [];
  const desktop: Desktop = {
    open: async () => {}, read: async () => [], press: async () => {}, close: () => {},
    launch: async (command, args) => { launched.push([command, ...args]); },
  };
  const server = await startServer({
    apiKey: "test", profile: {}, site: "http://127.0.0.1:9/", headless: true, fetchFn: sarvam.fetchFn, desktop, liveUrl, legalFolder: join(work, "out"), contactFile: join(work, "contact.json"),
  });
  const page = await chrome.newPage();
  page.setDefaultTimeout(8_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url);
    await page.getByRole("button", { name: "English" }).click();
    await run(page, launched);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
    await server.close();
  }
}
const tab = async (page: Page, name: string) => {
  const nav = page.getByRole("navigation");
  const direct = nav.getByRole("button", { name });
  if (await direct.isVisible()) return direct.click();
  // The less used screens are under "More".
  await nav.getByRole("button", { name: /^More/ }).click();
  await nav.getByRole("menuitem", { name }).click();
};
const type = async (page: Page, text: string) => {
  await page.getByPlaceholder("Or type here").fill(text);
  await page.keyboard.press("Enter");
};
const say = (text: string) => connections.at(-1)!.socket.send(JSON.stringify({ event: "transcript.final", text, language: "en-IN" }));
const POINTS = { points: [{ clause: 4, quote: "payable every year for 10 years", text: "You pay for 10 years." }, { clause: 4, quote: "not in there", text: "Invented." }] };

test("in the app: read a policy, ask about it, then catch a false claim while listening", async () => {
  const sarvam = fake({
    document_points: [POINTS],
    document_answer: [{ meaning: "", found: true, answer: "30% of the premiums.", sources: [{ clause: 0, quote: "30% of the total premiums paid is payable" }] }],
    claim_check: [
      { claims: [claim(1, "contradicts", "payable every year for 10 years", "You pay for 10 years, not 5.")] },
      { claims: [claim(1, "agrees", "The policy term is 15 years")] },
    ],
  });
  await withApp(sarvam, async (page) => {
    await tab(page, "My document");
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByText("You pay for 10 years.").waitFor();
    assert.equal(await page.getByText("Invented.").count(), 0);
    await type(page, "What if I stop after 2 years?");
    await page.getByText("30% of the premiums.", { exact: true }).waitFor();
    await page.getByText("30% of the total premiums paid is payable").first().waitFor();

    await type(page, "And after 4 years?"); // No reply is saved for this one.
    await page.getByText("Sarvam didn't reply, so I couldn't check.").waitFor();

    await tab(page, "Listen live");
    const start = page.getByRole("button", { name: "Start listening" });
    assert.ok(await start.isDisabled(), "the other person must be told first");
    await page.getByText("I have told the other person").click();
    await start.click();
    await page.getByRole("heading", { name: "Listening" }).waitFor();
    say("You only pay for five years.");
    const clash = page.locator(".clash");
    await clash.waitFor();
    assert.match(await clash.innerText(), /payable every year for 10 years[\s\S]*not 5/);

    // The connection drops, comes back by itself, and listening carries on.
    connections.at(-1)!.socket.terminate();
    while (connections.length < 2) await page.waitForTimeout(100);
    await page.waitForTimeout(300);
    say("The term is fifteen years.");
    await page.getByText("Matches: 1").waitFor();
    await page.waitForTimeout(500);
    assert.ok(connections.at(-1)!.bytes >= 3_200 && connections.at(-1)!.bytes % 3_200 === 0, "real sound arrived in 100 ms pieces");
    say("Something the model can't be asked about."); // No reply is saved for this one.
    await page.getByText("This couldn't be checked.").waitFor();
    await page.getByRole("button", { name: "Stop listening" }).click();
    await page.getByText("1 thing was different from the document. 1 thing couldn't be checked.").waitFor();
  });
  assert.match(sarvam.prompts.at(-2)!, /context only:\n- You only pay for five years/);
});

test("in the app: a scam call raises the full-screen warning, even if the model can't be reached", async () => {
  const sarvam = fake({ scam_check: [] });
  await withApp(sarvam, async (page) => {
    await tab(page, "Listen live");
    await page.getByText("I have told the other person").click();
    await page.getByRole("button", { name: "Start listening" }).click();
    await page.getByRole("heading", { name: "Listening" }).waitFor();
    say("This is the CBI. There is a money laundering case against you.");
    say("You are under digital arrest. Do not disconnect. Transfer the money now.");
    const alarm = page.getByRole("alertdialog");
    await alarm.waitFor();
    assert.match(await alarm.innerText(), /Hang up now[\s\S]*no “digital arrest”[\s\S]*1930/);
    await page.getByRole("button", { name: "I have hung up" }).click();
    assert.equal(await alarm.count(), 0);
  });
  assert.ok(sarvam.spoken.some((text) => /Hang up now/.test(text)));
});

test("in the app: one sentence opens a rent agreement, which is finished, edited and saved", async () => {
  const sarvam = fake({ route: [{ kind: "rent" }], form_values: [{ values: [
    ...["landlord", "landlordAddress", "tenant", "tenantAddress", "property", "city"].map((key) => ({ key, value: `Test ${key}` })),
    { key: "rent", value: "15000" }, { key: "deposit", value: "45000" },
  ] }] });
  await withApp(sarvam, async (page, launched) => {
    await tab(page, "Home"); // The app opens on the landing page.
    await type(page, "I need a rent agreement, rent is 15 thousand");
    await page.getByText("Please tell me: Start date").waitFor();
    assert.equal(await page.getByLabel("Read and check").count(), 0);
    await page.getByLabel("Start date").fill("2027-01-05");
    await page.getByLabel("Start date").blur();
    const preview = page.getByLabel("Read and check");
    await preview.waitFor();
    assert.match(await preview.inputValue(), /₹15,000 a month[\s\S]*₹45,000/);
    await preview.fill(`${await preview.inputValue()}\n\nMy own extra line.`);
    await page.getByRole("button", { name: "Save as PDF and Word" }).click();
    await page.getByRole("button", { name: "Show in folder" }).click({ timeout: 40_000 });
    const files = (await readdir(join(work, "out"))).filter((name) => name.startsWith("rent"));
    assert.deepEqual(files.map((name) => name.split(".").pop()).sort(), ["docx", "pdf"]);
    const pdf = files.find((name) => name.endsWith("pdf"))!;
    assert.equal((await stat(join(work, "out", pdf))).mode & 0o777, 0o600);
    const saved = await readDocument(await readFile(join(work, "out", pdf)), pdf, { client: sarvam.client, allowUpload: false, signal });
    assert.match(saved.clauses.map(({ text }) => text).join(" "), /15,000[\s\S]*My own extra line/);
    while (!launched.length) await page.waitForTimeout(50);
    assert.equal(launched[0]![0], "nautilus");
  });
});

test("in the app: reporting a fraud puts 1930 first and never submits anything", async () => {
  const sarvam = fake({});
  await withApp(sarvam, async (page, launched) => {
    await tab(page, "Scam help");
    await page.getByRole("button", { name: "I lost money" }).click();
    assert.match(await page.locator(".urgent").innerText(), /^Do this first\s+Call 1930 now/);
    const portal = page.getByRole("link", { name: "Open cybercrime.gov.in" });
    assert.equal(await portal.getAttribute("href"), "https://cybercrime.gov.in/");
    assert.deepEqual(launched, []);
  });
  assert.ok(sarvam.paths.every((path) => path === "/text-to-speech"));
});

test("documents from other websites are refused", async () => {
  const server = await startServer({ apiKey: "test", profile: {}, site: "http://127.0.0.1:9/" });
  try {
    const post = (query: string, origin: string) =>
      fetch(`http://${server.host}/document?${query}`, { method: "POST", body: "x", headers: { origin } }).then(({ status }) => status);
    assert.equal(await post(`token=${server.token}`, "https://evil.test"), 403);
    assert.equal(await post("token=wrong", `http://${server.host}`), 403);
  } finally {
    await server.close();
  }
});

/** Set SHOTS to a folder to look at the screens. */
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  for (const [button, language] of [["हिन्दी", "hi"], ["தமிழ்", "ta"], ["English", "en"]] as const) {
    await page.getByRole("button", { name: button }).click();
    await page.screenshot({ path: join(process.env.SHOTS, `${name}-${language}.png`), fullPage: true });
  }
};
const lastSaved = async (kind: string) => join(work, "out", (await readdir(join(work, "out"))).filter((name) => name.startsWith(kind) && name.endsWith(".pdf")).sort().at(-1)!);

test("in the app: check a policy for traps and deadlines, and work out a sum", async () => {
  const trap = { trap: "lock_in", favours: "other side", harsh: true, clause: 4, quote: "payable every year for 10 years", means: "You must pay for 10 years.", ask: "Ask for a shorter payment period." };
  // The policy has a cancellation period of 30 days, which the code finds by itself.
  const due = (prompt: string) => ({ times: [...prompt.matchAll(/^(\d+): "30 days" in \[(\d+)\]$/gm)].filter(([, , clause]) => prompt.includes(`[${clause}] 4.1`)).map(([, number]) =>
    ({ number: Number(number), about: "", must_act: true, what: "Return the policy", event: "getting the policy", before: false, event_date: "" })) });
  const sum = { other_question: false, sources: [{ clause: 0, quote: "30% of the total premiums paid is payable" }], missing: "", steps: [] };
  const sarvam = fake({
    document_points: [POINTS], document_traps: [(prompt) => ({ clauses: [{ ...trap, clause: Number(/\[(\d+)\][^\n]*payable every year for 10 years/.exec(prompt)![1]) }] }), { clauses: [] }],
    document_deadlines: [due, due],
    document_answer: [{ meaning: "", asks_amount: true, found: true, answer: "You get 30% of the premiums.", sources: sum.sources }],
    document_sum: [{ ...sum, missing: "How much do you pay each year?" }, { ...sum,
      steps: [
        { label: "Paid so far", op: "multiply", first: { from: "person", value: "50000", unit: "rupees" }, second: { from: "person", value: "2", unit: "years" } },
        { label: "You get", op: "percent", first: { from: "document", value: "30", unit: "percent" }, second: { from: "step", value: "1", unit: "rupees" } },
      ] }],
  });
  await withApp(sarvam, async (page, launched) => {
    await tab(page, "My document");
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByRole("button", { name: "Check for traps" }).click();
    await page.getByText("You must pay for 10 years.").waitFor();
    await page.getByText("Serious", { exact: true }).waitFor();
    await page.getByText("were not checked").waitFor(); // Only one clause was judged.
    await page.getByRole("button", { name: "Find deadlines" }).click();
    const date = page.locator(".event-date input");
    await date.fill("2027-01-31");
    await page.getByText("2 March 2027").waitFor();
    await page.getByRole("button", { name: "Save reminders" }).click();
    await page.getByText(/reminders-.*\.ics/).waitFor();
    assert.equal(launched.at(-1)![0], "gnome-calendar");
    assert.match(await readFile(launched.at(-1)![1]!, "utf8"), /DTSTART;VALUE=DATE:20270302/);

    await type(page, "What do I get if I stop after 2 years?");
    await page.getByText("How much do you pay each year?").waitFor();
    await type(page, "50 thousand");
    await page.getByText("By the document's rule: ₹30,000").waitFor();
    await page.getByText("You get: 30% × ₹1,00,000 = ₹30,000").waitFor();
    await shot(page, "document");
  });
});

test("in the app: a promise that isn't on paper becomes a letter, but only if it is ticked", async () => {
  const sarvam = fake({ document_points: [POINTS], claim_check: [
    { claims: [{ ...claim(1, "contradicts", "payable every year for 10 years"), claim: "You pay for only 5 years" }] },
    { claims: [{ ...claim(1, "not_written", ""), claim: "A free phone" }] }, { claims: [{ ...claim(1, "not_written", ""), claim: "A free phone" }] },
  ] });
  await withApp(sarvam, async (page) => {
    await tab(page, "My document");
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByText("You pay for 10 years.").waitFor();
    await tab(page, "Listen live");
    await page.getByText("I have told the other person").click();
    await page.getByRole("button", { name: "Start listening" }).click();
    await page.getByRole("heading", { name: "Listening" }).waitFor();
    say("You pay for only five years.");
    await page.locator(".clash").waitFor();
    say("And you get a free phone.");
    await page.locator(".unwritten").waitFor();
    await page.getByRole("button", { name: "Stop listening" }).click();
    const write = page.getByRole("button", { name: "Write to them" });
    await write.waitFor();
    assert.ok(await write.isDisabled(), "nothing is ticked for the user");
    await page.getByRole("checkbox", { name: /only 5 years/ }).check();
    await shot(page, "listen");
    await write.click();
    await page.getByLabel("Your full name").fill("Asha");
    await page.getByLabel("Person or company you spoke to").fill("Suraksha Life");
    await page.getByLabel("Days to respond").fill("10");
    await page.getByLabel("Days to respond").blur();
    const preview = page.locator("#preview");
    await preview.waitFor();
    const letter = await preview.inputValue();
    assert.match(letter, /only 5 years[\s\S]*payable every year for 10 years[\s\S]*within 10 days/);
    assert.ok(!letter.includes("free phone"));
    await shot(page, "letter");
  });
});

test("in the app: a notice gets warning signs and a safe way to check it, never a stamp of approval", async () => {
  const quote = "payable every year for 10 years";
  const reply = (signs: object[]) => ({ kind: "tax", sender: { clause: 0, quote }, wants: [{ clause: 0, quote, text: "Pay for 10 years." }], signs });
  const sarvam = fake({ notice_check: [reply([{ sign: "secret", clause: 0, quote }]), reply([])], document_deadlines: [{ times: [] }] });
  await withApp(sarvam, async (page) => {
    await tab(page, "Scam help");
    assert.equal(await page.locator("input[type=file]").count(), 0, "how it arrived comes first");
    await page.getByText("On WhatsApp or SMS").click();
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByRole("heading", { name: "Strong warning signs" }).waitFor();
    await page.getByText("Don't ignore it.").waitFor();
    await page.getByText("Authenticate Notice/Order").waitFor();
    await shot(page, "notice");
    await page.getByRole("button", { name: "Remove" }).click();
    await page.getByText("By hand").click();
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByRole("heading", { name: "I can't tell if this is real" }).waitFor();
    await page.getByText("This check couldn't be finished").waitFor(); // No deadlines are saved for this one.
    assert.doesNotMatch((await page.locator(".activity").innerText()).replace("I can't tell if this is real", ""), /is (genuine|safe|real)/);
  });
  assert.ok(sarvam.spoken.some((text) => text.includes("strong warning signs")));
});

test("in the app: a story and papers become one PDF with a timeline", async () => {
  const sarvam = fake({ route: [{ kind: "case" }], case_events: [{ events: [{ source: 0, clause: 1, quote: "I paid Rs 5,000 on 5 March 2026", what: "Paid Rs 5,000.", date: "5 March 2026" }] }] });
  await withApp(sarvam, async (page) => {
    await tab(page, "Write a document");
    await type(page, "I paid Rs 5,000 on 5 March 2026.");
    await page.getByRole("heading", { name: "Case file for a dispute" }).waitFor();
    await type(page, "He never came."); // More of the story, not a new request.
    await page.locator("#story").waitFor();
    await page.waitForFunction(() => (document.querySelector("#story") as HTMLTextAreaElement).value.includes("He never came."));
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.locator(".evidence").getByText("policy.pdf").waitFor();
    await page.getByRole("button", { name: "Make the timeline" }).click();
    const event = page.locator(".event");
    await event.waitFor();
    assert.equal(await event.locator("input").inputValue(), "2026-03-05");
    await event.locator("textarea").fill("Paid the agent Rs 5,000 in cash.");
    await page.getByRole("button", { name: "Save the case file as PDF" }).click();
    await page.getByText(/case-.*\.pdf/).waitFor({ timeout: 30_000 });
    await shot(page, "case");
  });
  const saved = await lastSaved("case-");
  const { clauses } = await readDocument(await readFile(saved), "case.pdf", { client: fake({}).client, allowUpload: false, signal });
  const text = clauses.map((clause) => clause.text).join("\n");
  assert.match(text, /Paid the agent Rs 5,000 in cash/);
  assert.match(text, /30% of the total premiums paid is payable/);
  if (process.env.SHOTS) await writeFile(join(process.env.SHOTS, "case.pdf"), await readFile(saved));
});

test("in the app: a problem becomes a route, a comparison shows new figures, and the law is quoted", async () => {
  const sarvam = fake({
    problem_facts: [{ category: "refund", party: "Sharma Traders", amount: "5000", date: "5 March 2026", complained: false }],
    law_search: [], law_pick: [], law_answer: [(prompt: string) => ({ found: true, answer: "File within 2 years.", sources: [{ clause: Number(/\[(\d+)\] Consumer Protection Act, 2019, section 69 /.exec(prompt)![1]), quote: "within two years from the date on which the cause of action has arisen" }] })],
    document_points: [POINTS],
    document_compare: [{ changes: [] }],
  });
  await withApp(sarvam, async (page) => {
    await tab(page, "Solve a problem");
    await type(page, "Sharma Traders will not refund Rs 5,000 for a mixer I bought on 5 March 2026.");
    await page.getByText("For the amount you gave, it goes to the District Commission.").waitFor();
    await page.getByText("2028-03-05").waitFor();
    await shot(page, "problem");
    await page.getByRole("button", { name: "Write the letter or complaint" }).click();
    await page.getByLabel("Company or shop name").waitFor();
    assert.equal(await page.getByLabel("Company or shop name").inputValue(), "Sharma Traders");
    await tab(page, "Know the law");
    await type(page, "What does section 69 of the Consumer Protection Act say?");
    await page.getByText("File within 2 years.").waitFor();
    await shot(page, "law");
    await tab(page, "My document");
    await page.locator("input[type=file]").setInputFiles(POLICY);
    await page.getByText("You pay for 10 years.").waitFor();
    await page.getByLabel("Choose the newer version").setInputFiles(POLICY);
    await page.getByText("No changes were found in the text.").waitFor();
    await tab(page, "Scam help");
    await page.locator(".trusted-details > summary").click();
    await page.getByLabel("Name").fill("Asha");
    await page.getByLabel("Mobile number").fill("9876543210");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    assert.match((await page.getByRole("link", { name: "Tell Asha on WhatsApp" }).getAttribute("href"))!, /^https:\/\/wa\.me\/919876543210\?text=/);
    await shot(page, "scam");
  });
});
