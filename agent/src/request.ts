import { InvalidPlanError } from "./actions.ts";
import type { SarvamClient } from "./sarvam.ts";

export type RequestKind = "task" | "video" | "cannot";
export interface RequestCheck {
  kind: RequestKind;
  /** For cannot: why, in the user's language. */
  reason: string;
}
export type CheckRequest = (instruction: string, language: string, signal: AbortSignal) => Promise<RequestCheck>;

// This runs before any page is shown. With a form on screen, the model tends to fill it in
// whatever the user asked for.
const SYSTEM = `You sort requests for an assistant that works on a computer. Reply with JSON.
kind:
- task: anything that can be done on a website (forms, searches, questions, bookings, shopping, playing a web game), a sum, a written text note, a stopwatch or timer, or opening Files or Calendar.
- video: the user wants a video made that shows or explains a website.
- cannot: the result can only be a phone call, a song or other audio, a picture, a video that is not about a website, a message in a phone app, or a change to the computer itself.
Websites can book tickets, order things and send forms, so those are always task unless the user says to do it by phone call. If you are unsure, choose task.
reason: for cannot, one short polite sentence in the user's language saying what you can't do. Otherwise empty.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "reason"],
  properties: { kind: { type: "string", enum: ["task", "video", "cannot"] }, reason: { type: "string" } },
};

export function sarvamRequestCheck(client: SarvamClient): CheckRequest {
  return async (instruction, language, signal) => {
    const raw = await client.chat([
      { role: "system", content: SYSTEM },
      { role: "user", content: `Request: ${instruction}\nUser's language: ${language}` },
    ], { name: "request_check", schema: SCHEMA }, signal, 512);
    try {
      const { kind, reason } = JSON.parse(raw) as Partial<RequestCheck>;
      if (kind === "task" || kind === "video" || kind === "cannot") {
        return { kind, reason: typeof reason === "string" ? reason.trim() : "" };
      }
    } catch {
      // Reported below, like any other unusable reply.
    }
    throw new InvalidPlanError("The request could not be understood. Please try again");
  };
}

export const ROUTES = ["document", "listen", "scam", "report", "rent", "deposit", "consumer", "notice", "case", "law", "problem", "other"] as const;
export type RouteKind = (typeof ROUTES)[number];

const ROUTE_SYSTEM = `You send a person's request to the right part of an app. Reply with JSON.
kind:
- document: a question about a document, policy, contract or agreement they have
- listen: they want the app to listen while someone explains something to them
- scam: they describe a suspicious or threatening call or message, or ask if something is a scam
- report: they lost money to fraud or want to report a cybercrime
- rent: they want a rent agreement written
- deposit: they want a letter asking a landlord to return a deposit
- consumer: they want a complaint letter to a company or shop
- notice: they received a notice, summons or letter from the police, a court, the tax office or a bank
- case: they want to put together evidence, a timeline or a file for a dispute
- law: a general question about Indian law, rights or time limits, not about their own document
- problem: they describe a dispute or wrong done to them, such as a faulty product, a refused refund, a bank, insurance, landlord or builder problem, and want to know what to do
- other: anything else, such as filling a web form, a search, a sum, a note or a video`;

/** Used on the home and writing screens, where the words alone decide what to open. */
export function sarvamRouter(client: SarvamClient): (text: string, signal: AbortSignal) => Promise<RouteKind> {
  return async (text, signal) => {
    const raw = await client.chat([
      { role: "system", content: ROUTE_SYSTEM }, { role: "user", content: `Request: ${text}` },
    ], { name: "route", schema: {
      type: "object", additionalProperties: false, required: ["kind"], properties: { kind: { type: "string", enum: ROUTES } },
    } }, signal, 512);
    try {
      const { kind } = JSON.parse(raw) as { kind?: unknown };
      const known = ROUTES.find((route) => route === kind);
      if (known) return known;
    } catch {
      // Falls through: the browser agent checks the request again.
    }
    return "other";
  };
}
