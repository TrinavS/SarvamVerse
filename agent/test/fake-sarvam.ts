import { SarvamClient } from "../src/sarvam.ts";

export type Reply = object | ((prompt: string) => object);

/** Answers each kind of model call from its own list, so nothing here uses Sarvam. */
export function fake(replies: Record<string, Reply[]>, documentPages: string[] = []) {
  const prompts: string[] = [];
  const spoken: string[] = [];
  const paths: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    paths.push(new URL(url).pathname);
    if (url.endsWith("/text-to-speech")) {
      spoken.push(JSON.parse(init.body as string).text);
      return Response.json({ audios: ["AAAA"] });
    }
    if (url.endsWith("/job/parse")) return Response.json({ job_id: "j1", status: "pending" }, { status: 201 });
    if (url.endsWith("/status")) return Response.json({ status: "completed" });
    if (url.endsWith("/results")) {
      return Response.json({ documents: [{ pages: documentPages.map((text) => ({ blocks: [{ text, reading_order: 1 }] })) }] });
    }
    const body = JSON.parse(init.body as string);
    const prompt = body.messages.at(-1).content as string;
    prompts.push(prompt);
    const name = body.response_format.json_schema.name as string;
    const reply = replies[name]?.shift();
    if (!reply) return Response.json({ error: { message: `no reply saved for ${name}` } }, { status: 400 });
    const content = JSON.stringify(typeof reply === "function" ? reply(prompt) : reply);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content } }] });
  }) as typeof fetch;
  return { client: new SarvamClient("test", () => {}, fetchFn), fetchFn, prompts, spoken, paths };
}
