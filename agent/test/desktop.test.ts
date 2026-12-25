import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Action } from "../src/actions.ts";
import { runTask } from "../src/agent.ts";
import { Calculator, calculatorKeys, Clocks, type Control, type Desktop } from "../src/desktop.ts";
import { createPlaces } from "../src/places.ts";
import type { Planner } from "../src/planner.ts";

const NOTES = mkdtempSync(join(tmpdir(), "notes-"));
after(() => rmSync(NOTES, { recursive: true }));

const control = (over: Partial<Control>): Control =>
  ({ role: "button", name: "", text: null, press: true, enabled: true, checked: false, ...over });

/** A pretend desktop with a working calculator. */
function fakeDesktop(options: { dropKeys?: boolean; clocks?: string[] } = {}) {
  const pressed: string[] = [];
  let display = "";
  const desktop: Desktop = {
    open: async () => {},
    launch: async (command) => { pressed.push(`launch ${command}`); },
    close: () => {},
    read: async (app) => app === "clocks"
      ? [control({ role: "label", press: false, text: "Mumbai" }), control({ role: "label", press: false, text: "19\u200e∶57" }),
        ...(options.clocks ?? []).map((name) => control({ name }))]
      : [control({ role: "label", press: false, text: "SECRET 23÷2.7" }), control({ role: "text", press: false, text: display })],
    press: async (_, names) => {
      pressed.push(...names);
      for (const name of names) {
        if (name === "C") display = "";
        else if (name === "=") display = String(eval(display.replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-")));
        else if (!(options.dropKeys && display.endsWith(name))) display += name;
      }
    },
  };
  return { desktop, pressed };
}
const act = (type: Action["type"], id: number | null, value: string | null = null): Action => ({ type, id, value });
const places = (desktop: Desktop) => createPlaces({
  desktop, demoSite: "http://127.0.0.1:1", ownSite: null, notesFolder: NOTES, openSite: async () => { throw new Error("no website here"); },
});

async function run(desktop: Desktop, start: string, plans: Action[][], approve = async () => true) {
  const list = places(desktop);
  const prompts: string[] = [];
  const finishing: boolean[] = [];
  const planner: Planner = async ({ snapshot, only }) => {
    prompts.push(JSON.stringify(snapshot));
    finishing.push(only === "finish");
    return plans.shift() ?? assert.fail("too many model calls");
  };
  const result = await runTask({
    instruction: "x", language: "en-IN", surface: (await list.open(start))!, places: list, place: start, planner, profile: {},
    user: { approve, ask: async () => null, onStep: () => {} },
  });
  return { result, prompts, finishing };
}

test("sums are cleaned up, and anything else is rejected", () => {
  assert.equal(calculatorKeys("1,25,000 / 4 - 2 =")?.join(""), "125000÷4−2");
  for (const bad of ["", "sqrt(4)", "2+a", "+", "1".repeat(31)]) assert.equal(calculatorKeys(bad), null, bad);
});

test("the calculator answers, and past calculations stay private", async () => {
  const { desktop } = fakeDesktop();
  const { result, prompts } = await run(desktop, "Calculator", [[act("fill", 1, "125*18")], [act("done", null, "2250")]]);
  assert.equal(result.status, "completed", result.summary);
  assert.match(result.steps[0]!, /the result is 2250/);
  assert.match(prompts[1]!, /Result: 2250/);
  assert.doesNotMatch(prompts.join(), /SECRET/);
});

test("a wrongly entered sum is never solved", async () => {
  const { desktop, pressed } = fakeDesktop({ dropKeys: true });
  const outcome = await new Calculator(desktop).execute(act("fill", 1, "7000+1"));
  assert.equal(outcome.ok, false);
  assert.ok(!pressed.includes("="));
});

test("clock buttons known to be safe work, and others need approval", async () => {
  const { desktop, pressed } = fakeDesktop({ clocks: ["Start", "Delete alarm"] });
  const { result } = await run(desktop, "Clocks", [[act("click", 1), act("click", 2)]], async () => false);
  assert.equal(result.status, "declined");
  assert.deepEqual(pressed, ["Start"]);
  assert.equal((await new Clocks(desktop).execute(act("click", 1))).ok, false, "nothing works before the app is read");
});

test("the user's location and look-alike buttons are not shared", async () => {
  const snapshot = await new Clocks(fakeDesktop({ clocks: ["Delete", "Delete", "Timer"] }).desktop).snapshot();
  assert.equal(snapshot.text, "19∶57");
  assert.deepEqual(snapshot.elements.map(({ name }) => name), ["Timer"]);
});

test("once a note is saved, only finishing or asking is allowed", async () => {
  const { result, finishing } = await run(fakeDesktop().desktop, "Notes", [
    [act("fill", 1, "Buy milk"), act("click", 2), act("fill", 1, "Again")], [act("done", null, "Saved")],
  ]);
  assert.equal(result.status, "completed", result.summary);
  assert.deepEqual(finishing, [false, true]);
  assert.equal(readdirSync(NOTES).length, 1);
});

test("repeating the same press makes the agent wrap up", async () => {
  const press = [act("click", 1)];
  const { finishing } = await run(fakeDesktop({ clocks: ["Start"] }).desktop, "Clocks", [press, press, [act("done", null, "ok")]]);
  assert.deepEqual(finishing, [false, false, true]);
});

test("opening the place already on screen does nothing", async () => {
  const { result } = await run(fakeDesktop().desktop, "Calculator", [[act("open", null, "Calculator")], [act("done", null, "ok")]]);
  assert.match(result.steps[0]!, /already open/);
});

test("only listed places open, and private apps are never controlled", async () => {
  const { desktop, pressed } = fakeDesktop();
  const { result } = await run(desktop, "Calculator", [
    [act("open", null, "Terminal")], [act("open", null, "files")],
    [act("navigate", null, "https://example.com")], [act("done", null, "ok")],
  ]);
  assert.match(result.steps[0]!, /Terminal can't be opened/);
  assert.match(result.steps[1]!, /Opened Files for the user/);
  assert.match(result.steps[2]!, /FAILED/);
  assert.deepEqual(pressed, ["launch nautilus"]);
});

test("the real helper refuses apps outside its list and survives bad requests", () => {
  const helper = fileURLToPath(new URL("../desktop/helper.py", import.meta.url));
  const input = ['{"id":1,"command":"read","app":"ptyxis"}', '{"id":2,"command":"press","app":"calculator"}'].join("\n");
  const output = execFileSync("/usr/bin/python3", ["-I", helper], { input, encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
  const replies = output.trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(replies.map(({ id, ok }) => [id, ok]), [[1, false], [2, false]]);
  assert.match(replies[0].error, /not allowed/);
});
