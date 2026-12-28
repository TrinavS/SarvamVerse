/** What a fair document of this kind would normally say, and which of it this one leaves out. */
import type { SarvamClient } from "../sarvam.ts";
import { object, prove, QUOTE, RULES, type Source } from "./answer.ts";
import { renderClauses, type Clause, type LegalDocument, type Masker } from "./document.ts";
import type { Label } from "./fields.ts";
import { parse } from "./parse.ts";
import { PROTECTIONS, type DocKind, type Protection } from "./protection-kinds.ts";
import { findParts } from "./search.ts";

export interface Missing {
  title: Label;
  ask: Label;
  /** Parts on the same subject, which may cover it after all. Empty if there are none. */
  maybe: Source[];
}
export interface ProtectionResult {
  kind: DocKind;
  /** How many protections were checked. */
  checked: number;
  missing: Missing[];
}

/** By its words, so the model can't choose a shorter list to pass. */
export function docKind({ name, clauses }: LegalDocument): DocKind {
  const text = `${name} ${clauses.map(({ text }) => text).join(" ")}`.toLowerCase();
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const scores: [DocKind, number][] = [
    ["rent", count(/\b(landlord|tenant|lessor|lessee|rent)\b|किराय|मकान मालिक|வாடகை/g)],
    ["insurance", count(/\b(insur\w+|policyholder|sum assured|premium)\b|बीमा|காப்பீடு/g)],
    ["loan", count(/\b(borrower|lender|loan|emi|instal?ments?)\b|ऋण|कर्ज़|கடன்/g)],
    ["job", count(/\b(employee|employer|salary|probation|resign\w*)\b|कर्मचारी|वेतन|ஊழியர்/g)],
    ["purchase", count(/\b(allottee|promoter|possession|apartment|flat buyer|builder)\b|कब्ज़ा|बिल्डर/g)],
  ];
  const [kind, score] = scores.sort((a, b) => b[1] - a[1])[0]!;
  return score >= 3 ? kind : "other";
}

const SYSTEM = `You check a document for protections an ordinary person should have. Reply with JSON, one entry for each protection listed, by its key.
First find the part that talks about the same subject, then judge what it does for the person signing.
quote and clause: the words of that part. Empty and 0 if no part talks about it.
verdict: "gives" if those words give the protection. "takes_away" if they allow the very thing it guards against, such as entry at any time without telling. "silent" if no part talks about it.
${RULES}`;

export async function findMissing(client: SarvamClient, document: LegalDocument, masker: Masker, signal: AbortSignal): Promise<ProtectionResult> {
  const kind = docKind(document);
  const wanted: readonly Protection[] = PROTECTIONS[kind];
  // One at a time: asked about a whole list, the model sometimes answers "no" to all of it without reading.
  const ask = async ({ key, about }: Protection, clauses: Clause[]) => {
    const reply = parse(await client.chat([
      { role: "system", content: SYSTEM },
      { role: "user", content: `${renderClauses(clauses, masker)}\n\nProtection:\n- ${key}: ${about}` },
    ], { name: "document_protections", schema: object({ protections: { type: "array", minItems: 1, maxItems: 1, items: object({
      key: { type: "string", enum: [key] }, ...QUOTE, verdict: { type: "string", enum: ["gives", "takes_away", "silent"] },
    }) } }) }, signal, 4_000, "medium"));
    const raw = (Array.isArray(reply.protections) ? reply.protections as Record<string, unknown>[] : []).find((item) => item.key === key);
    if (!raw) throw new Error("Nothing was checked");
    const claimed = raw.verdict === "gives";
    return { claimed, silent: raw.verdict === "silent", present: claimed && prove([raw], document, masker).length > 0 };
  };
  const judged: { protection: Protection; near: Clause[]; present: boolean; claimed: boolean }[] = [];
  let failed = 0;
  for (const protection of wanted) {
    const near = findParts(document.clauses, { subject: "", words: protection.words.split(" ") }, 2);
    let verdict = await ask(protection, document.clauses).catch(() => null);
    // A second, narrower look when a part on the same subject seems to have been passed over.
    if (!verdict || (verdict.silent && near.length)) verdict = await ask(protection, near.length ? near : document.clauses).catch(() => verdict);
    signal.throwIfAborted();
    if (!verdict) failed++;
    // What couldn't be checked is listed as missing, never counted as there.
    judged.push({ protection, near, present: verdict?.present ?? false, claimed: verdict?.claimed ?? true });
  }
  if (failed === wanted.length) throw new Error("Nothing was checked");
  return {
    kind,
    checked: judged.length,
    missing: judged.filter(({ present }) => !present).map(({ protection, near, claimed }) => ({
      // "Yes" without a real quote is not proof either way, so the closest parts are shown.
      title: protection.title, ask: protection.ask, maybe: near.slice(0, claimed ? 2 : 1).map(({ id, page, text }) => ({ clause: id, page, quote: text })),
    })),
  };
}
