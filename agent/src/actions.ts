export const ACTION_TYPES = [
  "navigate", "click", "fill", "select", "scroll", "read", "open", "video", "ask_user", "cannot", "done",
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

/** Flat on purpose: one shape keeps the schema small and easy for the model. */
export interface Action {
  type: ActionType;
  /** Element number from the page snapshot. */
  id: number | null;
  /** URL, text to fill, option label, scroll direction, question or summary. */
  value: string | null;
  /** For open: facts from this screen that later steps need. */
  note?: string;
}

export const MAX_ACTIONS = 5;

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["actions"],
  properties: {
    actions: {
      type: "array",
      minItems: 1,
      maxItems: MAX_ACTIONS,
      items: {
        type: "object",
        additionalProperties: false,
        // Only type is required. The model tends to leave out unused parts, and when the schema
        // forbids that, constrained decoding can print whitespace until the token limit.
        required: ["type"],
        properties: {
          type: { type: "string", enum: ACTION_TYPES },
          id: { type: ["integer", "null"] },
          value: { type: ["string", "null"] },
          note: { type: "string" },
        },
      },
    },
  },
} as const;

/** Narrower replies for moments when the model tends to go wrong if given a free choice. */
export type Only = "finish" | "facts";
export const ONLY_TYPES: Record<Only, readonly ActionType[]> = {
  finish: ["done", "ask_user", "cannot"],
  facts: ["open", "navigate"],
};

export const onlySchema = (only: Only) => ({
  type: "object",
  additionalProperties: false,
  required: ["actions"],
  properties: {
    actions: {
      type: "array",
      minItems: 1,
      maxItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: only === "facts" ? ["type", "note", "value"] : ["type", "value"],
        properties: {
          type: { type: "string", enum: ONLY_TYPES[only] },
          ...(only === "facts" ? { note: { type: "string" } } : {}),
          value: { type: "string" },
        },
      },
    },
  },
});

export class InvalidPlanError extends Error {}

const NEEDS_ID: ReadonlySet<ActionType> = new Set(["click", "fill", "select"]);
const NEEDS_VALUE: ReadonlySet<ActionType> = new Set([
  "navigate", "select", "scroll", "open", "ask_user", "cannot", "done",
]);

/** Never trust the API's schema guarantee: check every plan locally as well. */
export function parsePlan(raw: string): Action[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new InvalidPlanError("The plan is not valid JSON");
  }
  const actions = (data as { actions?: unknown } | null)?.actions;
  if (!Array.isArray(actions) || actions.length === 0) {
    throw new InvalidPlanError("The plan has no actions");
  }
  if (actions.length > MAX_ACTIONS) {
    throw new InvalidPlanError(`The plan has more than ${MAX_ACTIONS} actions`);
  }
  return actions.map(parseAction);
}

function parseAction(input: unknown, index: number): Action {
  const fail = (why: string): never => {
    throw new InvalidPlanError(`Action ${index + 1}: ${why}`);
  };
  if (typeof input !== "object" || input === null) return fail("not an object");
  const { type, id = null, value = null, note } = input as Record<string, unknown>;
  if (!ACTION_TYPES.includes(type as ActionType)) return fail(`unknown type ${String(type)}`);
  const kind = type as ActionType;
  if (id !== null && !Number.isInteger(id)) return fail("id must be a whole number");
  if (value !== null && typeof value !== "string") return fail("value must be text");
  if (NEEDS_ID.has(kind) && id === null) return fail(`${kind} needs an id`);
  if (NEEDS_VALUE.has(kind) && !value?.trim()) return fail(`${kind} needs a value`);
  // An empty fill is fine: it leaves a field blank or clears it.
  if (kind === "fill" && value === null) return fail("fill needs a value");
  if (kind === "scroll" && value !== "up" && value !== "down") return fail("scroll must be up or down");
  if (note !== undefined && typeof note !== "string") return fail("note must be text");
  const action: Action = { type: kind, id: id as number | null, value };
  return kind === "open" && note?.trim() ? { ...action, note: note.trim().slice(0, 800) } : action;
}
