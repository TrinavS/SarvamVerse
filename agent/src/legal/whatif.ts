import type { SarvamClient } from "../sarvam.ts";
import { list, object, prove, QUOTE, RULES, spokenName, type Source } from "./answer.ts";
import { languageName, renderClauses, type Clause, type LegalDocument, type Masker } from "./document.ts";
import { digitsIn, numbersIn } from "./numbers.ts";
import { parse } from "./parse.ts";

const UNITS = ["rupees", "percent", "days", "months", "years", "number"] as const;
type Measure = (typeof UNITS)[number];
const OPS = { add: "+", subtract: "−", multiply: "×", divide: "÷", percent: "%", smaller: "min", larger: "max" } as const;
type Op = keyof typeof OPS;
interface Amount { value: number; unit: Measure }

export interface Sum {
  /** Each line of the sum, worked out here. */
  steps: string[];
  result: string;
  sources: Source[];
}
export type SumReply =
  | { type: "sum"; sum: Sum }
  /** Something only the person knows. */
  | { type: "ask"; question: string }
  /** The latest words are about something else. */
  | { type: "other" }
  /** No sum that can be proven. */
  | { type: "unclear"; sources: Source[] };

const SYSTEM = `You prepare a sum for a person who asks "what if" about a document. You never work out the answer: code does that. Reply with JSON.
case: the person's case in one short sentence in the document's language, with their figures in digits.
other_question: true only if the person's latest words are a new question instead of a detail for the first one.
sources: the quotes holding the rule and every figure the sum needs, such as the percentage and the yearly amount.
rule: one short sentence in the document's language: which row, year or band fits this case, and what it gives.
missing: one short question in the language asked for, if the sum needs a figure that is neither in the document nor in the person's words, such as the yearly premium. Never assume a figure. Otherwise empty.
steps: the sum, in order. The last step is the answer. Each has:
- label: what this step gives, in a few words in the language asked for, without any figures
- op: add, subtract, multiply, divide, percent (first is the percentage, second is the amount), smaller, or larger
- first, second: a figure, with:
  from: "document", "person", "calendar" for 12 months in a year, 365 days in a year or 7 days in a week, or "step" for the result of an earlier step
  value: digits only, without commas. For "step", the number of that step, counted from 1.
  unit: rupees, percent, days, months, years or number
Leave steps empty only if something is missing or the document has no rule.
Example, for "[2] The fee is Rs 2,000 a month. [5] On leaving after 6 months, 25% of the fees paid is returned." and "What do I get back if I leave after 8 months?":
step 1: "Fees paid", multiply, first 2000 rupees from document, second 8 months from person
step 2: "You get back", percent, first 25 percent from document, second 1 rupees from step
${RULES}`;
const FIGURE = object({ from: { type: "string", enum: ["document", "person", "calendar", "step"] }, value: { type: "string" }, unit: { type: "string", enum: UNITS } });
const schema = (followUp: boolean) => object({
  case: { type: "string" }, ...(followUp ? { other_question: { type: "boolean" } } : {}),
  sources: { type: "array", minItems: 1, maxItems: 5, items: object(QUOTE) }, rule: { type: "string" }, missing: { type: "string" },
  steps: list(object({ label: { type: "string" }, op: { type: "string", enum: Object.keys(OPS) }, first: FIGURE, second: FIGURE }), 8),
});

export async function workOut(
  client: SarvamClient, document: LegalDocument, parts: Clause[], masker: Masker, words: string[], language: string, signal: AbortSignal,
): Promise<SumReply> {
  const reply = parse(await client.chat([
    { role: "system", content: SYSTEM },
    { role: "user", content: [
      renderClauses(parts, masker), `Document language: ${languageName(document.clauses)}\nWrite label and missing in: ${spokenName(language)}`,
      `The person said:\n${words.map((text) => `- ${masker.mask(text)}`).join("\n")}`,
    ].join("\n\n") },
  ], { name: "document_sum", schema: schema(words.length > 1) }, signal, 4_096, "medium"));
  if (words.length > 1 && reply.other_question === true) return { type: "other" };
  const sources = prove(reply.sources, document, masker);
  if (!sources.length) return { type: "unclear", sources };
  if (typeof reply.missing === "string" && reply.missing.trim()) return { type: "ask", question: reply.missing.trim() };
  const sum = calculate(reply.steps, sources, words.join("\n"));
  return sum ? { type: "sum", sum: { ...sum, sources } } : { type: "unclear", sources };
}

const CALENDAR: [number, Measure][] = [[12, "months"], [365, "days"], [7, "days"], [12, "number"], [365, "number"], [7, "number"]];

/** Null if any figure can't be proven, or the units don't fit together. */
export function calculate(raw: unknown, sources: Source[], words: string): { steps: string[]; result: string } | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const written = numbersIn(sources.map(({ quote }) => quote).join("\n"));
  const said = numbersIn(words);
  const done: Amount[] = [];
  const figure = (item: Record<string, unknown> | undefined): Amount | null => {
    const digits = typeof item?.value === "string" ? item.value.replaceAll(",", "") : "";
    if (!item || !/^\d+(\.\d+)?$/.test(digits)) return null;
    const value = Number(digits);
    if (item.from === "step") return done[value - 1] ?? null;
    const unit = UNITS.find((name) => name === item.unit);
    const proven = item.from === "document" ? written.has(value) : item.from === "person" ? said.has(value)
      : item.from === "calendar" && CALENDAR.some(([amount, measure]) => amount === value && measure === unit);
    return unit && proven ? { value, unit } : null;
  };
  const steps: string[] = [];
  for (const { label, op, first, second } of raw as Record<string, unknown>[]) {
    const [a, b] = [figure(first as Record<string, unknown>), figure(second as Record<string, unknown>)];
    const result = a && b && typeof op === "string" && op in OPS ? apply(op as Op, a, b) : null;
    if (!a || !b || !result || !Number.isFinite(result.value) || result.value < 0) return null;
    done.push(result);
    const name = typeof label === "string" && !digitsIn(label).length ? label.trim() : "";
    const sign = OPS[op as Op];
    const shown = op === "percent" ? `${show(a)} × ${show(b)}` : op === "smaller" || op === "larger" ? `${sign}(${show(a)}, ${show(b)})` : `${show(a)} ${sign} ${show(b)}`;
    steps.push(`${name ? `${name}: ` : ""}${shown} = ${show(result)}`);
  }
  return { steps, result: show(done.at(-1)!) };
}

function apply(op: Op, a: Amount, b: Amount): Amount | null {
  if (op === "percent") return a.unit === "percent" && b.unit !== "percent" ? { value: (a.value * b.value) / 100, unit: b.unit } : null;
  if (op === "multiply") {
    if (a.unit === "percent" || b.unit === "percent" || (a.unit === "rupees" && b.unit === "rupees")) return null;
    const unit = a.unit === "rupees" || b.unit === "rupees" ? "rupees" : a.unit === "number" ? b.unit : b.unit === "number" ? a.unit
      : a.unit === "years" ? b.unit : b.unit === "years" ? a.unit : null;
    return unit && { value: a.value * b.value, unit };
  }
  if (op === "divide") {
    if (!b.value || (b.unit === "rupees" && a.unit !== "rupees") || b.unit === "percent") return null;
    return { value: a.value / b.value, unit: a.unit === b.unit ? "number" : a.unit };
  }
  // Rupees can't be added to months.
  if (a.unit !== b.unit) return null;
  const value = op === "add" ? a.value + b.value : op === "subtract" ? a.value - b.value : op === "smaller" ? Math.min(a.value, b.value) : Math.max(a.value, b.value);
  return { value, unit: a.unit };
}

function show({ value, unit }: Amount): string {
  const text = value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return unit === "rupees" ? `₹${text}` : unit === "percent" ? `${text}%` : unit === "number" ? text : `${text} ${unit}`;
}
