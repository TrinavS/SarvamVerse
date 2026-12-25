import type { Action } from "./actions.ts";
import type { PageElement } from "./browser.ts";

/** Why approval is needed. The UI translates these. */
export type ApprovalCode = "submits" | "lasting" | "unknown";

export type Verdict =
  | { decision: "allow" }
  | { decision: "approve"; code: ApprovalCode; reason: string }
  | { decision: "refuse"; reason: string };

const ALLOW: Verdict = { decision: "allow" };

const SENSITIVE =
  /\b(otp|one time (password|code|pin)|password|passcode|passwd|cvv|cvc|(credit|debit|atm)?\s?card (number|no)|upi pin|atm pin|security code)\b/i;
const CONSEQUENTIAL =
  /\b(pay|buy|purchase|order|checkout|send|submit|delete|remove|confirm|publish|post|transfer|book|register|apply|agree|accept|consent|declare|cancel|unsubscribe|sign|log ?out)\b/i;
/** Button labels known to be harmless. Every other label needs approval, in any language. */
const HARMLESS =
  /^(next|back|previous|close|dismiss|no thanks|not now|menu|open menu|search|show more|show less|show|hide|more|expand|collapse|x|×)$/i;

export function isSensitive(el: PageElement): boolean {
  if (el.inputType === "password") return true;
  if (/one-time-code|^cc-|password/.test(el.autocomplete)) return true;
  return SENSITIVE.test(`${el.name} ${el.fieldName}`.replace(/[_-]+/g, " "));
}

/**
 * Decides risk from the page and the action only. The model has no input here,
 * and anything not recognised as harmless falls through to approval.
 */
export function assess(
  action: Action,
  el: PageElement | null,
  allowedHosts: ReadonlySet<string>,
): Verdict {
  switch (action.type) {
    case "navigate":
      return isAllowedUrl(action.value ?? "", allowedHosts)
        ? ALLOW
        : { decision: "refuse", reason: "This website is not part of the task" };
    case "fill":
    case "select":
      return el && isSensitive(el)
        ? { decision: "refuse", reason: "Passwords, OTPs and card details must be typed by you" }
        : ALLOW;
    case "click":
      return el ? assessClick(el, allowedHosts) : { decision: "refuse", reason: "Unknown element" };
    default:
      return ALLOW;
  }
}

function assessClick(el: PageElement, allowedHosts: ReadonlySet<string>): Verdict {
  if (el.trusted) return ALLOW;
  if (el.submits && !el.searches) {
    return { decision: "approve", code: "submits", reason: "This submits the form" };
  }
  if (CONSEQUENTIAL.test(el.name)) {
    return { decision: "approve", code: "lasting", reason: "This may have a lasting effect" };
  }
  if (el.searches) return ALLOW;
  if (el.role === "link" && /^https?:/.test(el.href)) {
    return isAllowedUrl(el.href, allowedHosts)
      ? ALLOW
      : { decision: "refuse", reason: "This link leaves the task's website" };
  }
  if (["checkbox", "radio", "tab", "combobox", "textbox"].includes(el.role)) return ALLOW;
  return HARMLESS.test(el.name.trim())
    ? ALLOW
    : { decision: "approve", code: "unknown", reason: "I can't tell what this button does" };
}

export function isAllowedUrl(url: string, allowedHosts: ReadonlySet<string>): boolean {
  try {
    const { protocol, host } = new URL(url);
    return (protocol === "https:" || protocol === "http:") && allowedHosts.has(host);
  } catch {
    return false;
  }
}

const YES = new Set([
  "y", "yes", "yes please", "ok", "okay", "haan", "han", "haan ji", "ji haan", "theek hai",
  "हाँ", "हां", "हा", "जी हाँ", "जी हां", "हाँ जी", "हां जी", "ठीक है", "हाँ कर दो", "हां कर दो", "जमा कर दो", "हाँ जमा कर दो", "हां जमा कर दो",
  "ஆம்", "ஆமாம்", "சரி", "అవును", "సరే", "ಹೌದು", "ಸರಿ", "അതെ", "ശരി",
  "হ্যাঁ", "হ্যা", "ঠিক আছে", "होय", "हो", "હા", "ਹਾਂ", "ਹਾਂ ਜੀ", "ହଁ",
]);
const NO = new Set([
  "n", "no", "nahi", "nahin", "stop", "cancel", "नहीं", "नही", "मत करो", "रुको", "रुकिए",
  "இல்லை", "வேண்டாம்", "కాదు", "వద్దు", "ಇಲ್ಲ", "ಬೇಡ", "അല്ല", "വേണ്ട",
  "না", "नाही", "नको", "ના", "ਨਹੀਂ", "ନା",
]);

/** The whole reply must be a known yes. "Yes, but change the date" is unclear, so not a yes. */
export function parseReply(text: string): "yes" | "no" | "unclear" {
  const reply = text
    .normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ").trim();
  // Normalise the sets too: some Indic letters have more than one encoding.
  const has = (set: Set<string>) => [...set].some((word) => word.normalize("NFC") === reply);
  if (has(YES)) return "yes";
  if (has(NO)) return "no";
  return "unclear";
}
