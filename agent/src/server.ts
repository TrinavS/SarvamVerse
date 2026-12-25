import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { runTask, type Approval, type UserLink } from "./agent.ts";
import { AgentBrowser } from "./browser.ts";
import { languageOf, phrase, phraseLanguage, type PhraseKey } from "./phrases.ts";
import { sarvamPlanner } from "./planner.ts";
import type { Profile } from "./profile.ts";
import { VERSION, type FromUi, type Stats, type ToUi } from "./protocol.ts";
import { openReceipt, type Receipt } from "./receipt.ts";
import { SarvamClient, type CallStats } from "./sarvam.ts";
import { VoiceLink } from "./voice.ts";

const UI_DIR = new URL("../dist/ui/", import.meta.url);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
};
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; media-src data:; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
};
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

export interface ServerOptions {
  apiKey: string;
  profile: Profile;
  /** The website used until the user picks another. */
  site: string;
  port?: number;
  /** Overrides the user's "show window" setting. */
  headless?: boolean;
  fetchFn?: typeof fetch;
  saveReceipt?: (receipt: Receipt) => Promise<string>;
}

export async function startServer(options: ServerOptions) {
  const token = randomBytes(24).toString("base64url");
  let host = "";

  const http = createServer(async (request, response) => {
    // Checking Host stops other websites reaching this server through a DNS trick.
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const file = path === "/" ? "index.html" : path.slice(1);
    const known = request.headers.host === host && /^(index\.html|assets\/[\w-]+(\.[\w-]+)*)$/.test(file);
    const body = known ? await readFile(new URL(file, UI_DIR)).catch(() => null) : null;
    response.writeHead(body ? 200 : 404, {
      ...HEADERS, "Content-Type": (body && TYPES[extname(file)]) || "text/plain",
    });
    response.end(body ?? "Not found");
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  let session: Session | null = null;
  http.on("upgrade", (request, socket, head) => {
    if (!isTrusted(request, host, token)) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    if (session) {
      socket.end("HTTP/1.1 409 Conflict\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      const current = new Session(ws, options);
      session = current;
      ws.on("close", () => {
        // Nobody can see or stop the agent any more, so stop it.
        session = null;
        void current.close();
      });
    });
  });

  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(options.port ?? 0, "127.0.0.1", resolve);
  });
  host = `127.0.0.1:${(http.address() as AddressInfo).port}`;

  return {
    /** The token follows #, so browsers never send it in requests or referrers. */
    url: `http://${host}/#${token}`,
    host,
    token,
    async close() {
      await session?.close();
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      });
    },
  };
}

function isTrusted(request: IncomingMessage, host: string, token: string): boolean {
  const given = Buffer.from(new URL(request.url ?? "/", "http://localhost").searchParams.get("token") ?? "");
  const expected = Buffer.from(token);
  return request.headers.host === host && request.headers.origin === `http://${host}` &&
    given.length === expected.length && timingSafeEqual(given, expected);
}

class Session {
  private readonly ws: WebSocket;
  private readonly options: ServerOptions;
  private readonly client: SarvamClient;
  private settings: { readBack: boolean; showWindow: boolean; site: string; language: string };
  private stats: Stats = emptyStats();
  private task: { cancel: AbortController; link: VoiceLink; language: string } | null = null;
  private running: Promise<void> = Promise.resolve();
  private browser: AgentBrowser | null = null;
  private speech = new AbortController();
  private receipt: Receipt | null = null;
  private looking: Promise<void> | null = null;
  private lookAgain = false;
  private listening: AbortController | null = null;

  constructor(ws: WebSocket, options: ServerOptions) {
    this.ws = ws;
    this.options = options;
    this.settings = { readBack: false, showWindow: false, site: options.site, language: "hi-IN" };
    this.client = new SarvamClient(options.apiKey, (call) => this.count(call), options.fetchFn);
    ws.on("message", (raw) => {
      const message = parseMessage(String(raw));
      if (!message) return this.send({ type: "notice", text: "The page sent something unexpected" });
      this.receive(message).catch((error: unknown) => {
        this.send({ type: "notice", text: error instanceof Error ? error.message : String(error) });
      });
    });
    this.send({ type: "ready", version: VERSION, site: options.site });
  }

  async close() {
    this.listening?.abort();
    this.speech.abort();
    this.task?.cancel.abort();
    await this.running;
    await this.browser?.close().catch(() => {});
    this.browser = null;
  }

  private async receive(message: FromUi) {
    switch (message.type) {
      case "settings":
        this.settings = {
          readBack: message.readBack, showWindow: message.showWindow, language: message.language, site: message.site.trim() || this.options.site,
        };
        return;
      case "receipt": {
        if (!this.receipt) return;
        const file = await (this.options.saveReceipt ?? openReceipt)(this.receipt);
        return this.send({ type: "receipt-saved", file });
      }
      case "cancel":
        this.listening?.abort();
        this.speech.abort();
        this.task?.cancel.abort();
        return;
      case "approve":
        this.speech.abort();
        this.task?.link.press(message.id, message.yes);
        return;
      case "text":
        this.speech.abort();
        return this.hear(message.text, languageOf(message.text, this.settings.language), message.replyTo);
      case "audio": {
        this.speech.abort();
        this.listening?.abort();
        const listening = (this.listening = new AbortController());
        const audio = new Blob([Buffer.from(message.data, "base64")], { type: "audio/webm" });
        // A short reply is too little to detect a language from: a Tamil "aam" was heard as "um".
        const expected = message.replyTo === null ? "unknown" : this.task?.language;
        const heard = await this.client.transcribe(audio, "speech.webm", expected, listening.signal).catch((error) => {
          if (listening.signal.aborted) return null;
          throw error;
        });
        if (heard) this.hear(heard.text, heard.language ?? this.settings.language, message.replyTo);
      }
    }
  }

  private hear(text: string, language: string, replyTo: number | null) {
    if (!text.trim()) {
      const again = phrase(this.settings.language, "unheard");
      this.send({ type: "notice", text: again });
      this.say(again, phraseLanguage(this.settings.language));
      return;
    }
    this.send({ type: "transcript", text, language });
    if (replyTo !== null) return this.task?.link.reply(replyTo, text);
    if (this.task) return this.send({ type: "notice", text: "A task is already running. Stop it first." });
    this.running = this.run(text, language);
  }

  private async run(instruction: string, language: string) {
    const cancel = new AbortController();
    const link = new VoiceLink({
      language,
      profile: this.options.profile,
      send: (message) => this.send(message),
      say: (text, spoken) => this.say(text, spoken),
      readBack: () => this.settings.readBack,
      look: () => this.look(),
    });
    this.task = { cancel, link, language };
    this.stats = emptyStats();
    this.receipt = null;
    let approved: Approval | null = null;
    const user: UserLink = {
      approve: async (request) => {
        const yes = await link.approve(request);
        if (yes) approved = request;
        return yes;
      },
      ask: (question) => link.ask(question),
      onStep: (step) => link.onStep(step),
    };
    const say = (key: PhraseKey) => this.say(phrase(language, key), phraseLanguage(language));
    try {
      this.send({ type: "started", site: this.settings.site });
      say("start");
      await this.browser?.close().catch(() => {});
      this.browser = await AgentBrowser.open(siteUrl(this.settings.site), {
        headless: this.options.headless ?? !this.settings.showWindow,
      });
      this.look();
      const result = await runTask({
        instruction, language, browser: this.browser, planner: sarvamPlanner(this.client),
        profile: this.options.profile, user, signal: cancel.signal,
      });
      const done = approved as Approval | null;
      if (result.status === "completed" && done) {
        this.receipt = { site: done.site, summary: result.summary, values: done.values, time: new Date() };
      }
      this.look();
      this.send({ type: "result", status: result.status, summary: result.summary, receipt: !!this.receipt });
      if (result.status === "completed") link.speakSafely(result.summary, "done");
      else say(result.status);
    } catch (error) {
      const summary = error instanceof Error ? error.message.split("\n")[0]! : String(error);
      this.send({ type: "result", status: "failed", summary, receipt: false });
      say("failed");
    } finally {
      this.task = null;
    }
  }

  /** Sends a fresh picture, taking one at a time and always ending with the latest state. */
  private look() {
    this.lookAgain = true;
    this.looking ??= (async () => {
      while (this.lookAgain) {
        this.lookAgain = false;
        const image = await this.browser?.picture();
        if (image) this.send({ type: "view", image });
      }
      this.looking = null;
    })();
  }

  /** Newer speech replaces older speech, so the user never hears a stale message. */
  private say(text: string, language: string) {
    this.speech.abort();
    const speech = (this.speech = new AbortController());
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.client.speak(text, language, speech.signal).then(
      (audio) => {
        if (!speech.signal.aborted) this.send({ type: "speech", audio: audio.toString("base64") });
      },
      () => {
        if (!speech.signal.aborted) this.send({ type: "notice", text: "The voice reply isn't available right now" });
      },
    );
  }

  private count(call: CallStats) {
    this.stats.sarvamMs += call.ms;
    if (call.kind === "chat") {
      this.stats.modelCalls++;
      this.stats.inputTokens += call.inputTokens;
      this.stats.outputTokens += call.outputTokens;
    }
    this.send({ type: "stats", ...this.stats });
  }

  private send(message: ToUi) {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(message));
  }
}

function emptyStats(): Stats {
  return { modelCalls: 0, inputTokens: 0, outputTokens: 0, sarvamMs: 0 };
}

function siteUrl(site: string): string {
  const url = URL.parse(/^https?:\/\//i.test(site) ? site : `https://${site}`);
  if (!url || !["http:", "https:"].includes(url.protocol)) throw new Error("That website address isn't valid");
  return url.href;
}

export function parseMessage(raw: string): FromUi | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const text = (key: string) => typeof data[key] === "string";
  const id = (value: unknown) => Number.isInteger(value);
  const reply = data.replyTo === null || id(data.replyTo);
  const valid =
    data.type === "settings" ? typeof data.readBack === "boolean" && typeof data.showWindow === "boolean" && text("site") && text("language")
    : data.type === "audio" ? text("data") && reply
    : data.type === "text" ? text("text") && reply
    : data.type === "approve" ? id(data.id) && typeof data.yes === "boolean"
    : data.type === "cancel" || data.type === "receipt";
  return valid ? (data as unknown as FromUi) : null;
}
