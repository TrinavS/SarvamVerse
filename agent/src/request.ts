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
