import { InvalidPlanError, type Action } from "./actions.ts";
import type { AgentBrowser, FormValue, PageElement, Snapshot } from "./browser.ts";
import type { Planner } from "./planner.ts";
import { resolveValue, revealValues, toDateInput, UnknownKeyError, type Profile } from "./profile.ts";
import { assess } from "./safety.ts";

export interface Approval {
  site: string;
  action: string;
  reason: string;
  values: FormValue[];
}

/** How the agent reaches the user. The terminal and the web UI each provide one. */
export interface UserLink {
  approve(request: Approval): Promise<boolean>;
  /** Null means the user gave no answer. */
  ask(question: string): Promise<string | null>;
  onStep(step: { text: string; ok: boolean }): void;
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

  const finish = (status: TaskResult["status"], summary: string): TaskResult =>
    ({ status, summary, modelCalls, steps });
  const record = (text: string, ok = true) => {
    steps.push(ok ? text : `FAILED: ${text}`);
    failures = ok ? 0 : failures + 1;
    user.onStep({ text, ok });
  };
  const ask = async (question: string): Promise<boolean> => {
    const answer = (await abortable(user.ask(revealValues(question, profile)), signal))?.trim();
    if (!answer) return false;
    record(`Asked "${question}" and the user said: ${answer}`);
    return true;
  };

  try {
    while (modelCalls < MAX_MODEL_CALLS) {
      signal.throwIfAborted();
      if (failures >= MAX_FAILURES_IN_A_ROW) {
        if (!(await ask(`I'm stuck: ${steps.at(-1)?.replace("FAILED: ", "")}. What should I do?`))) {
          return finish("failed", "The agent got stuck and had no further instructions");
        }
      }
      const snapshot = await browser.snapshot(fullText);
      fullText = false;
      let plan: Action[];
      modelCalls++;
      try {
        plan = await planner({ instruction, language, snapshot, history: steps, profile }, signal);
      } catch (error) {
        if (!(error instanceof InvalidPlanError)) throw error;
        record(`${error.message}`, false);
        continue;
      }
      const planned = await browser.fingerprint();

      for (const proposed of plan) {
        const action = matchElement(proposed, snapshot);
        signal.throwIfAborted();
        if (action.type === "done") return finish("completed", revealValues(action.value!, profile));
        if (action.type === "ask_user") {
          if (!(await ask(action.value!))) return finish("failed", "A question went unanswered");
          break;
        }
        if (action.type === "read") {
          fullText = true;
          record("Read more of the page");
          break;
        }

        const element = action.id === null ? null : (snapshot.elements[action.id - 1] ?? null);
        const label = describe(action, element);
        if (action.id !== null && !element) {
          record(`${label}: no such element`, false);
          break;
        }
        const verdict = assess(action, element, browser.allowedHosts);
        if (verdict.decision === "refuse") {
          record(`${label}: ${verdict.reason}`, false);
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

        if (verdict.decision === "approve") {
          const values = await browser.formValues(action.id!);
          // Don't rely on the model to notice gaps, and don't ask the user to approve them.
          const missing = [...new Set(values.filter((field) => field.missing).map((field) => field.label))];
          if (element?.submits && missing.length) {
            record(`${label}: required fields are still empty: ${missing.join(", ")}`, false);
            break;
          }
          const approved = await abortable(user.approve({
            site: new URL(browser.page.url()).host, action: label, reason: verdict.reason, values,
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
        let outcome = await browser.execute(resolved, { approved: verdict.decision === "approve" });
        // Filling twice is harmless. A click might have worked, so never repeat one blindly.
        if (!outcome.ok && (action.type === "fill" || action.type === "select")) {
          outcome = await browser.execute(resolved);
        }
        record(`${label}: ${outcome.detail}`, outcome.ok);
        const notices = browser.takeNotices();
        notices.forEach((notice) => steps.push(notice));
        // The rest of the plan was made for a page that no longer looks the same.
        if (!outcome.ok || notices.length || planned !== (await browser.fingerprint())) break;
      }
    }
    return finish("failed", `Stopped after ${MAX_MODEL_CALLS} model calls`);
  } catch (error) {
    if (signal.aborted) return finish("cancelled", "Stopped by the user");
    return finish("failed", error instanceof Error ? error.message : String(error));
  }
}

/** The model sometimes says "fill" for a dropdown. The meaning is clear, so correct it here. */
function matchElement(action: Action, snapshot: Snapshot): Action {
  const element = action.id === null ? undefined : snapshot.elements[action.id - 1];
  return action.type === "fill" && element?.options.length ? { ...action, type: "select" } : action;
}

/** Uses the unresolved value, so saved details never reach the step history. */
function describe(action: Action, element: PageElement | null): string {
  const target = element ? `"${element.name || element.role}"` : action.id === null ? "" : `[${action.id}]`;
  switch (action.type) {
    case "fill": return `Fill ${target} with ${action.value}`;
    case "select": return `Choose ${action.value} in ${target}`;
    case "click": return `Click ${target}`;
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
