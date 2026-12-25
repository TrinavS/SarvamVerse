import { InvalidPlanError, type Action } from "./actions.ts";
import type { AgentBrowser, FormValue, PageElement, Snapshot } from "./browser.ts";
import { phrase } from "./phrases.ts";
import type { Planner } from "./planner.ts";
import { resolveValue, revealValues, toDateInput, UnknownKeyError, type Profile } from "./profile.ts";
import { assess, type ApprovalCode } from "./safety.ts";

export interface Approval {
  site: string;
  action: string;
  /** The button's own label. */
  target: string;
  code: ApprovalCode;
  reason: string;
  values: FormValue[];
}

export interface Step {
  /** English detail, also used as the model's history. */
  text: string;
  ok: boolean;
  kind: Action["type"] | "problem";
  /** The page's own label for the element, if there is one. */
  target: string;
}

/** How the agent reaches the user. The terminal and the web UI each provide one. */
export interface UserLink {
  approve(request: Approval): Promise<boolean>;
  /** Null means the user gave no answer. */
  ask(question: string): Promise<string | null>;
  onStep(step: Step): void;
}

export interface TaskResult {
  status: "completed" | "declined" | "cancelled" | "failed";
  summary: string;
  modelCalls: number;
  steps: string[];
}

export interface TaskOptions {
  instruction: string;
  language: string;
  browser: AgentBrowser;
  planner: Planner;
  profile: Profile;
  user: UserLink;
  signal?: AbortSignal;
}

const MAX_MODEL_CALLS = 15;
const MAX_FAILURES_IN_A_ROW = 2;

export async function runTask(options: TaskOptions): Promise<TaskResult> {
  const { browser, planner, profile, user, instruction, language } = options;
  const signal = options.signal ?? new AbortController().signal;
  const steps: string[] = [];
  let modelCalls = 0;
  let failures = 0;
  let fullText = false;
  /** What was put in each field, and how often a field refused a value. */
  const placed = new Map<string, string>();
  const refused = new Map<string, number>();
  /** Radio groups already answered. Only new words from the user reopen them. */
  const answered = new Map<string, string>();

  const finish = (status: TaskResult["status"], summary: string): TaskResult =>
    ({ status, summary, modelCalls, steps });
  const record = (text: string, ok = true, kind: Step["kind"] = "problem", target = "") => {
    steps.push(ok ? text : `FAILED: ${text}`);
    failures = ok ? 0 : failures + 1;
    user.onStep({ text, ok, kind, target });
  };
  const ask = async (question: string): Promise<boolean> => {
    const answer = (await abortable(user.ask(revealValues(question, profile)), signal))?.trim();
    if (!answer) return false;
    answered.clear();
    record(`Asked "${question}" and the user said: ${answer}`, true, "ask_user");
    return true;
  };

  try {
    while (modelCalls < MAX_MODEL_CALLS) {
      signal.throwIfAborted();
      if (failures >= MAX_FAILURES_IN_A_ROW) {
        if (!(await ask(phrase(language, "stuck")))) {
          return finish("failed", "The agent got stuck and had no further instructions");
        }
      }
      const snapshot = await browser.snapshot(fullText);
      const alreadyRead = fullText;
      fullText = false;
      let plan: Action[];
      modelCalls++;
      try {
        plan = await planner({ instruction, language, snapshot, history: steps, profile, fullText: alreadyRead }, signal);
      } catch (error) {
        if (!(error instanceof InvalidPlanError)) throw error;
        record(`${error.message}`, false);
        continue;
      }
      const planned = await browser.fingerprint();
      const stepsBefore = steps.length;
      let acted = false;
      let fieldFailed = false;

      for (const proposed of plan) {
        const action = matchElement(proposed, snapshot);
        signal.throwIfAborted();
        if (action.type === "done") return finish("completed", revealValues(action.value!, profile));
        if (action.type === "ask_user") {
          if (!(await ask(action.value!))) return finish("failed", "A question went unanswered");
          break;
        }
        if (action.type === "read") {
          // Keep the long text for the next call, but never pay to read it again and again.
          fullText = true;
          record(alreadyRead ? "The page text was already shown" : "Read more of the page", !alreadyRead, "read");
          break;
        }

        const element = action.id === null ? null : (snapshot.elements[action.id - 1] ?? null);
        const label = describe(action, element);
        const target = element?.name ?? "";
        if (action.id !== null && !element) {
          record(`${label}: no such element`, false);
          break;
        }
        const field = `${snapshot.url}|${element?.fieldName}|${element?.name}`;
        const fills = action.type === "fill" || action.type === "select";
        if (fills && (refused.get(field) ?? 0) >= 2) {
          steps.push(`${label}: this field refused two values, left as it is`);
          continue;
        }
        const inPlace = fills && placed.get(field) === action.value && (element?.filled || !action.value);
        if (inPlace || isAlreadyChosen(action, element)) {
          // Clicking again would untick it. Kept in the history only, as nothing happened.
          steps.push(`${label}: already chosen, left as it is`);
          continue;
        }
        const radioGroup = action.type === "click" && element?.role === "radio" && element.group
          ? `${snapshot.url}|${element.group}` : null;
        const chosen = radioGroup && answered.get(radioGroup);
        if (chosen && chosen !== element!.name) {
          steps.push(`${label}: "${chosen}" was already chosen in "${element!.group}", left as it is`);
          continue;
        }
        const verdict = assess(action, element, browser.allowedHosts);
        if (verdict.decision === "refuse") {
          record(`${label}: ${verdict.reason}`, false, action.type, target);
          break;
        }

        let resolved: Action;
        try {
          resolved = action.type === "fill" || action.type === "select"
            ? { ...action, value: resolveValue(action.value!, profile) }
            : action;
          if (element?.inputType === "date") resolved.value = toDateInput(resolved.value!);
        } catch (error) {
          if (!(error instanceof UnknownKeyError)) throw error;
          record(`${label}: ${error.message}`, false);
          break;
        }

        // Look at the page again before submitting a form with a field that went wrong.
        if (verdict.decision === "approve" && fieldFailed) break;
        if (verdict.decision === "approve") {
          const values = await browser.formValues(action.id!);
          // Don't rely on the model to notice gaps, and don't ask the user to approve them.
          const missing = [...new Set(values.filter((field) => field.missing).map((field) => field.label))];
          if (element?.submits && missing.length) {
            record(`${label}: required fields are still empty: ${missing.join(", ")}`, false, "problem", missing.join(", "));
            break;
          }
          const approved = await abortable(user.approve({
            site: new URL(browser.page.url()).host, action: label, target, code: verdict.code,
            reason: verdict.reason, values,
          }), signal);
          if (!approved) return finish("declined", `Not approved: ${label}`);
          // The page may have changed while the user was deciding. Never submit something else.
          const same = planned === (await browser.fingerprint()) &&
            JSON.stringify(values) === JSON.stringify(await browser.formValues(action.id!));
          if (!same) {
            record(`${label}: the page changed after approval, so it was not clicked`, false);
            break;
          }
        }

        signal.throwIfAborted();
        acted = true;
        let outcome = await browser.execute(resolved, { approved: verdict.decision === "approve" });
        // Filling twice is harmless. A click might have worked, so never repeat one blindly.
        if (!outcome.ok && (action.type === "fill" || action.type === "select")) {
          outcome = await browser.execute(resolved);
        }
        if (radioGroup && outcome.ok) answered.set(radioGroup, element!.name);
        if (fills && outcome.ok) placed.set(field, action.value!);
        if (fills && !outcome.ok) refused.set(field, (refused.get(field) ?? 0) + 1);
        record(`${label}: ${outcome.detail}`, outcome.ok, action.type, target);
        const notices = browser.takeNotices();
        notices.forEach((notice) => steps.push(notice));
        // The rest of the plan was made for a page that no longer looks the same.
        // One bad field shouldn't hold up the others.
        if (fills && !outcome.ok) fieldFailed = true;
        if ((!outcome.ok && !fills) || notices.length || planned !== (await browser.fingerprint())) break;
      }
      if (!acted && steps.slice(stepsBefore).every((step) => step.endsWith("left as it is"))) {
        record("Nothing was left to change. If all is in place, click submit or use done", false);
      }
    }
    return finish("failed", `Stopped after ${MAX_MODEL_CALLS} model calls`);
  } catch (error) {
    if (signal.aborted) return finish("cancelled", "Stopped by the user");
    return finish("failed", error instanceof Error ? error.message : String(error));
  }
}

/** The model sometimes mixes up fill, select and click. Where the meaning is clear, correct it here. */
function matchElement(action: Action, snapshot: Snapshot): Action {
  const element = action.id === null ? undefined : snapshot.elements[action.id - 1];
  if (action.type === "select" && element && ["radio", "checkbox"].includes(element.role)) {
    return { ...action, type: "click" };
  }
  return action.type === "fill" && element?.options.length ? { ...action, type: "select" } : action;
}

function isAlreadyChosen(action: Action, element: PageElement | null): boolean {
  return action.type === "click" && action.value !== "off" && !!element?.checked &&
    ["radio", "checkbox"].includes(element.role);
}

/** Uses the unresolved value, so saved details never reach the step history. */
function describe(action: Action, element: PageElement | null): string {
  const target = element ? `"${element.name || element.role}"` : action.id === null ? "" : `[${action.id}]`;
  switch (action.type) {
    case "fill": return action.value ? `Fill ${target} with ${action.value}` : `Leave ${target} empty`;
    case "select": return `Choose ${action.value} in ${target}`;
    case "click": return `${action.value === "off" ? "Untick" : "Click"} ${target}`;
    case "navigate": return `Open ${action.value}`;
    default: return `${action.type} ${action.value ?? ""}`.trim();
  }
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
