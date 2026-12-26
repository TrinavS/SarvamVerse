import type { SarvamClient } from "../sarvam.ts";
import { list, object, prove, QUOTE, RULES, spokenName, unprovenNumbers, type KeyPoint, type Source } from "./answer.ts";
import { renderClauses, type Clause, type LegalDocument, type Masker } from "./document.ts";
import { NOTICE_KINDS, NOTICE_SIGNS, type Arrival, type NoticeKind, type NoticeSign } from "./notice-kinds.ts";
import { digitsIn } from "./numbers.ts";
import { parse } from "./parse.ts";

/** One of these is enough. Real offices never ask for them. */
const STRONG: readonly NoticeSign[] = ["pay_private", "pay_or_arrest", "secret", "video", "codes"];

export interface NoticeCheck {
  kind: NoticeKind;
  arrived: Arrival;
  /** There is no result for "real", because nobody can tell that from the paper alone. */
  level: "strong" | "unknown";
  sender: Source | null;
  wants: KeyPoint[];
  signs: { sign: NoticeSign; source: Source | null }[];
}

const SYSTEM = `You explain an official-looking notice to an ordinary person in India and look for signs of fraud. Reply with JSON.
kind: who it claims to be from: police (also CBI or Central Bureau of Investigation, ED, customs, narcotics and cyber cell), court, tax, bank (also loan companies), or other.
sender: a quote naming who it claims to be from.
wants: up to 4 things the person is told to do, such as appear, reply or pay, with every date and amount. Leave out addresses and background. text: one short, plain sentence in the language asked for, saying only what the quote says. If the notice only claims something, write that it claims it.
signs: only signs that are really there, each with its quote:
- pay_private: money must go to a person, a UPI ID, a QR code, a "safe" or "verification" account, or be paid in gift cards or crypto. Normal fees, taxes, loan dues or fines paid at an office, bank or official portal are not a sign.
- pay_or_arrest: paying money will stop an arrest or close a criminal case
- secret: told not to tell family, a lawyer or others
- video: told to stay on a call or video, or "digital arrest"
- codes: asks for an OTP, PIN, password, card details or screen sharing
- rush: must act within hours or the same day
Leave signs empty for an ordinary notice. Never say that the notice is real or safe.
${RULES}`;
const MODEL_SIGNS = NOTICE_SIGNS.filter((sign) => sign !== "free_email" && sign !== "electronic_police");
const SCHEMA = object({
  kind: { type: "string", enum: NOTICE_KINDS }, sender: object(QUOTE),
  wants: list(object({ ...QUOTE, text: { type: "string" } }), 4), signs: list(object({ sign: { type: "string", enum: MODEL_SIGNS }, ...QUOTE }), 6),
});

export async function checkNotice(
  client: SarvamClient, document: LegalDocument, masker: Masker, arrived: Arrival, language: string, signal: AbortSignal,
): Promise<NoticeCheck> {
  const reply = parse(await client.chat([
    { role: "system", content: SYSTEM },
    { role: "user", content: `${renderClauses(document.clauses, masker)}\n\nWrite text in: ${spokenName(language)}` },
  ], { name: "notice_check", schema: SCHEMA }, signal, 4_096, "medium"));
  const items = (key: string) => (Array.isArray(reply[key]) ? reply[key] as Record<string, unknown>[] : []);
  const sender = prove([reply.sender], document, masker)[0] ?? null;
  const named = NOTICE_KINDS.find((name) => name === reply.kind) ?? "other";
  // The advice depends on this, so an obvious name is not left to the model.
  const kind = named === "other" && sender && POLICE.test(sender.quote) ? "police" : named;
  const signs: NoticeCheck["signs"] = items("signs").flatMap((raw) => {
    const [source] = prove([raw], document, masker);
    const sign = MODEL_SIGNS.find((name) => name === raw.sign);
    return source && sign ? [{ sign, source }] : [];
  });
  signs.push(...signsInText(document, kind, arrived));
  const unique = signs.filter(({ sign }, i) => signs.findIndex((other) => other.sign === sign) === i);
  return {
    kind, arrived, signs: unique,
    level: unique.some(({ sign }) => STRONG.includes(sign)) || unique.length >= 2 ? "strong" : "unknown",
    sender,
    wants: wantsIn(items("wants"), document, masker),
  };
}

/** The model sometimes miscopies a date or names the wrong part, so the part that proves each sentence is found here. */
function wantsIn(raw: Record<string, unknown>[], document: LegalDocument, masker: Masker): KeyPoint[] {
  const wants = raw.flatMap((item): KeyPoint[] => {
    const text = typeof item.text === "string" ? masker.reveal(item.text.trim()) : "";
    const [quoted] = prove([item], document, masker);
    const proves = (clause: Clause | undefined) => !!clause && !unprovenNumbers(text, clause.text).length;
    const named = document.clauses.find(({ id }) => id === (quoted?.clause ?? item.clause));
    if (!text) return [];
    if (quoted && proves(named)) return [{ ...quoted, text }];
    const clause = proves(named) ? named! : digitsIn(text).length ? document.clauses.find(proves) : undefined;
    if (clause) return [{ clause: clause.id, page: clause.page, quote: clause.text, text }];
    // A wrong number is never shown. The paper's own words are.
    return named && !quoted ? [{ clause: named.id, page: named.page, quote: named.text, text: named.text }] : quoted ? [{ ...quoted, text: quoted.quote }] : [];
  });
  return wants.filter(({ clause, quote }, i) => wants.findIndex((other) => other.clause === clause && (other.quote.includes(quote) || quote.includes(other.quote))) === i);
}

const POLICE = /\b(police|c\.?b\.?i|central bureau of investigation|enforcement directorate|narcotics|customs|crime branch|cyber (cell|crime))\b|पुलिस|सीबीआई|போலீஸ்|காவல்/i;
const FREE_EMAIL = /[\w.+-]+@(gmail|yahoo|outlook|hotmail|rediffmail|protonmail|proton)\.[a-z.]{2,6}\b/i;
const SECTION_35 = /\b(section|sec\.?|u\/s)\s*(35|41[- ]?a)\b|धारा\s*(35|३५|41[- ]?[aए])/i;

/** Email addresses are hidden from the model, so these are looked for here. */
export function signsInText(document: LegalDocument, kind: NoticeKind, arrived: Arrival): NoticeCheck["signs"] {
  const find = (pattern: RegExp): Source | null => {
    for (const { id, page, text } of document.clauses) {
      const match = pattern.exec(text);
      if (match) return { clause: id, page, quote: match[0] };
    }
    return null;
  };
  // A person's own address can also be in a notice, so this alone is never a strong sign.
  const email = kind === "other" ? null : find(FREE_EMAIL);
  const section = kind === "police" && ["email", "whatsapp", "phone"].includes(arrived) ? find(SECTION_35) : null;
  return [...(email ? [{ sign: "free_email" as const, source: email }] : []), ...(section ? [{ sign: "electronic_police" as const, source: section }] : [])];
}
