import { randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import type { AddressInfo } from "node:net";
import { basename, extname, join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { abortable as untilStopped, runTask, type Approval, type UserLink } from "./agent.ts";
import { AgentBrowser } from "./browser.ts";
import { GnomeDesktop, type Desktop } from "./desktop.ts";
import { createPlaces, WIKIPEDIA } from "./places.ts";
import { QuotaError, quotaConfig, RateLimiter, Slots, SpendMeter, type QuotaConfig } from "./limits.ts";
import { assertPublicUrl } from "./netguard.ts";
import { clientIp, forgetVisitor, newCookie, newVisitor, share, visitorId, type Visitor } from "./visitors.ts";
import type { Places } from "./surface.ts";
import { languageOf, phrase, phraseLanguage, type PhraseKey } from "./phrases.ts";
import { sarvamPlanner } from "./planner.ts";
import { sarvamRequestCheck } from "./request.ts";
import type { Profile } from "./profile.ts";
import { LegalDesk } from "./legal/desk.ts";
import { loadContact, saveContact } from "./legal/contact.ts";
import { CATEGORIES } from "./legal/routes.ts";
import { DocumentError, MAX_FILE_BYTES, readDocument } from "./legal/document.ts";
import { ARRIVALS } from "./legal/notice-kinds.ts";
import { FORM_KINDS } from "./legal/fields.ts";
import { TABS, VERSION, type FromUi, type Stats, type Tab, type ToUi } from "./protocol.ts";
import { openReceipt, saveReceipt, type Receipt } from "./receipt.ts";
import { SarvamClient, type CallStats } from "./sarvam.ts";
import { makeVideo } from "./video.ts";
import { VoiceLink } from "./voice.ts";

const UI_DIR = new URL("../dist/ui/", import.meta.url);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
  ".pdf": "application/pdf", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ics": "text/calendar; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4", ".webm": "video/webm",
};
const HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; media-src 'self' data:; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "microphone=(self), display-capture=(self), camera=(), geolocation=()",
};
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

export interface ServerOptions {
  apiKey: string;
  profile: Profile;
  /** The website used until the user picks another. */
  site: string;
  port?: number;
  /** Interface to listen on. Defaults to 127.0.0.1; use "0.0.0.0" inside a container or behind a host such as Render. */
  hostname?: string;
  /** Public URL when behind a reverse proxy that terminates HTTPS, e.g. https://my-app.onrender.com. */
  publicUrl?: string;
  /** Overrides the user's "show window" setting. */
  headless?: boolean;
  fetchFn?: typeof fetch;
  desktop?: Desktop;
  notesFolder?: string;
  videoFolder?: string;
  legalFolder?: string;
  /** Replaces Sarvam's live transcription in tests. */
  liveUrl?: string;
  saveReceipt?: (receipt: Receipt) => Promise<string>;
  /** Where the trusted person's number is kept. */
  contactFile?: string;
  kanoonToken?: string;
  /**
   * For a phone on the same network, over HTTPS. Only the legal screens work then:
   * the browser agent and the desktop apps stay off, so nobody on the network can drive this computer.
   */
  lan?: { address: string; key: string; cert: string };
  /**
   * Open to strangers: no secret link. Each browser gets its own session and files, usage is limited,
   * websites must be public ones, and nothing on the server's desktop can be opened.
   */
  public?: boolean;
  quotas?: Partial<QuotaConfig>;
  /** False limits a public server to the demo form and Wikipedia. */
  customSites?: boolean;
}

const NO_DESKTOP: Desktop = { open: async () => {}, read: async () => [], press: async () => {}, launch: async () => {}, close: () => {} };

/** What all visitors of a public server share. */
interface Shared {
  quotas: QuotaConfig;
  meter: SpendMeter;
  limiter: RateLimiter;
  tasks: Slots;
  uploads: Slots;
}

export async function startServer(options: ServerOptions) {
  const { lan } = options;
  const open = options.public === true && !lan;
  if (lan || open) options = { ...options, desktop: NO_DESKTOP };
  if (open) options = { ...options, headless: true };
  const scheme = lan ? "https" : "http";
  const token = randomBytes(24).toString("base64url");
  const bindAddress = options.hostname ?? lan?.address ?? "127.0.0.1";
  const publicUrl = options.publicUrl ? new URL(options.publicUrl) : undefined;
  const publicOrigin = publicUrl?.origin;
  const publicHost = publicUrl?.host.toLowerCase();
  const behindProxy = publicOrigin !== undefined || options.hostname !== undefined;
  let host = "";

  const quotas = { ...quotaConfig(), ...options.quotas };
  const shared: Shared | null = open ? { quotas, meter: new SpendMeter(quotas), limiter: new RateLimiter(), tasks: new Slots(quotas.maxTasks), uploads: new Slots(3) } : null;
  const owner = newVisitor("local", false);
  const visitors = new Map<string, Visitor>();
  const sessions = new Map<Visitor, Session>();

  /** Who is asking: by their cookie on a public server, otherwise by the secret link. */
  const identify = (request: IncomingMessage): Visitor | null => {
    if (!shared) return hasToken(request, token) ? owner : null;
    return visitors.get(visitorId(request) ?? "") ?? null;
  };

  const header = (request: IncomingMessage, name: string) => {
    const value = request.headers[name];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };
  const firstHeader = (request: IncomingMessage, name: string) => header(request, name).split(",")[0]!.trim().toLowerCase();

  // Checking Host and Origin stops other websites reaching this server through a DNS trick or CSRF.
  const hostMatches = (request: IncomingMessage): boolean => {
    const actual = firstHeader(request, "host");
    if (!behindProxy) return actual === host.toLowerCase();
    if (publicHost) {
      // Some proxies rewrite Host and pass the public one here. Both must still name this service.
      return actual === publicHost || firstHeader(request, "x-forwarded-host") === publicHost;
    }
    // Behind a proxy without a configured public URL, accept the host the proxy forwarded.
    return actual.length > 0;
  };
  const sameOrigin = (request: IncomingMessage): boolean => {
    const origin = request.headers.origin;
    if (!origin) return false;
    if (publicOrigin) return origin === publicOrigin && hostMatches(request);
    if (!behindProxy) return firstHeader(request, "host") === host.toLowerCase() && origin === `${scheme}://${host}`;
    const proto = firstHeader(request, "x-forwarded-proto") || scheme;
    const requestHost = firstHeader(request, "x-forwarded-host") || firstHeader(request, "host");
    return hostMatches(request) && origin === `${proto}://${requestHost}`;
  };
  const refuse = (response: ServerResponse, status: number, text = "") =>
    void response.writeHead(status, { ...HEADERS, "Content-Type": "text/plain" }).end(text);

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    const path = url.pathname;
    if (path === "/healthz") return refuse(response, 200, "ok");
    if (shared && !shared.limiter.allow(`http ${clientIp(request, behindProxy)}`, 600, 60_000)) return refuse(response, 429, "Too many requests");
    if (path.startsWith("/file/")) {
      const visitor = hostMatches(request) ? identify(request) : null;
      const file = visitor?.files.get(path.slice(6));
      return file ? sendFile(request, response, file, url.searchParams.has("inline")) : refuse(response, 404, "Not found");
    }
    if (["/document", "/compare", "/notes", "/notice", "/case"].includes(path) && request.method === "POST") {
      const visitor = sameOrigin(request) ? identify(request) : null;
      const current = visitor && sessions.get(visitor);
      if (!current) return refuse(response, 403);
      const receive = () => path === "/notes" ? receiveNotes(request, response, current.client)
        : path === "/document" ? receiveDocument(request, response, current.desk) : receiveEvidence(path, request, response, current.desk);
      if (!shared) return receive();
      // One upload at a time each, and few at once, so memory and CPU stay bounded.
      if (visitor.uploading || !shared.uploads.tryTake()) return refuse(response, 429, "busy");
      visitor.uploading = true;
      try {
        shared.meter.upload(visitor.usage, visitor.ip);
        await receive();
      } catch (error) {
        if (!(error instanceof QuotaError)) throw error;
        current.warn(error.message);
        refuse(response, 429, "busy");
      } finally {
        visitor.uploading = false;
        shared.uploads.free();
      }
      return;
    }
    const isSpaRoute = path === "/" || path === "/app" || /^\/(problem|law|document|listen|scam|draft|tasks)$/.test(path);
    const file = isSpaRoute ? "index.html" : path.slice(1);
    const known = hostMatches(request) && /^(index\.html|assets\/[\w-]+(\.[\w-]+)*)$/.test(file);
    const body = known ? await readFile(new URL(file, UI_DIR)).catch(() => null) : null;
    const secure = publicUrl ? publicUrl.protocol === "https:" : behindProxy && firstHeader(request, "x-forwarded-proto") === "https";
    const existing = shared ? visitorId(request) : null;
    response.writeHead(body ? 200 : 404, {
      ...HEADERS, "Content-Type": (body && TYPES[extname(file)]) || "text/plain",
      ...(secure ? { "Strict-Transport-Security": "max-age=31536000" } : {}),
      ...(shared && body && file === "index.html" && !(existing && visitors.has(existing)) ? { "Set-Cookie": newCookie(secure), "Cache-Control": "no-store" } : {}),
    });
    response.end(body ?? "Not found");
  };
  const listener = (request: IncomingMessage, response: ServerResponse) => {
    // One bad request must never take the server down for everyone.
    handle(request, response).catch((error: unknown) => {
      console.error("Request failed:", error instanceof Error ? error.message : error);
      if (response.headersSent) response.destroy();
      else refuse(response, 400, "Bad request");
    });
  };
  const http = lan ? createSecureServer({ key: lan.key, cert: lan.cert }, listener) : createServer(listener);

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  const alive = new WeakSet<WebSocket>();

  const end = (visitor: Visitor, code: number, reason: string) => {
    const session = sessions.get(visitor);
    if (!session) return;
    sessions.delete(visitor);
    session.disconnect(code, reason);
  };

  /** Why this visitor can't come in, or null. */
  const admit = (id: string, ip: string): Visitor | string => {
    const known = visitors.get(id);
    const others = [...sessions.keys()].filter((visitor) => visitor !== known);
    if (others.length >= quotas.maxVisitors) return "The demo is full right now. Please try again in a few minutes.";
    if (others.filter((visitor) => visitor.ip === ip).length >= quotas.maxVisitorsPerIp) return "Too many open sessions from your network.";
    if (known) return known;
    if (!shared!.limiter.allow(`visit ${ip}`, 30, 3_600_000)) return "Too many new sessions from your network. Please try again later.";
    // Keep the records bounded by dropping whoever has been away longest.
    if (visitors.size >= quotas.maxVisitors * 5) {
      const [oldest] = [...visitors].filter(([, visitor]) => !sessions.has(visitor)).sort(([, a], [, b]) => a.seen - b.seen);
      if (oldest) {
        forgetVisitor(oldest[1]);
        visitors.delete(oldest[0]);
      }
    }
    const visitor = newVisitor(ip, true);
    visitors.set(id, visitor);
    return visitor;
  };

  http.on("upgrade", (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    const id = shared ? visitorId(request) : null;
    const ip = clientIp(request, behindProxy);
    // Refused handshakes are rate-limited too, so they can't be used to flood the process.
    if (shared && !shared.limiter.allow(`upgrade ${ip}`, 120, 60_000)) {
      socket.end("HTTP/1.1 429 Too Many Requests\r\n\r\n");
      return;
    }
    if (!hostMatches(request) || !sameOrigin(request) || !(shared ? id : hasToken(request, token))) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      // A too large or broken message closes this connection only.
      ws.on("error", () => ws.terminate());
      const visitor = shared ? admit(id!, ip) : owner;
      if (typeof visitor === "string") {
        ws.send(JSON.stringify({ type: "notice", text: visitor } satisfies ToUi));
        ws.close(4003, visitor);
        return;
      }
      end(visitor, 4001, "Opened in another tab");
      const session = new Session(ws, options, visitor, shared);
      sessions.set(visitor, session);
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      ws.on("close", () => {
        visitor.seen = Date.now();
        // Nobody can see or stop the agent any more, so stop it.
        if (sessions.get(visitor) === session) sessions.delete(visitor);
        void session.close();
      });
    });
  });

  const sweep = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
    for (const [id, visitor] of visitors) {
      if (sessions.has(visitor) || Date.now() - visitor.seen < quotas.visitorIdleMs) continue;
      forgetVisitor(visitor);
      visitors.delete(id);
    }
  }, 30_000);
  sweep.unref();

  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(options.port ?? 0, bindAddress, resolve);
  });
  host = `${bindAddress}:${(http.address() as AddressInfo).port}`;

  const base = publicOrigin ?? `${scheme}://${host}`;
  return {
    /** The token follows #, so browsers never send it in requests or referrers. */
    url: open ? `${base}/app` : `${base}/#${token}`,
    host,
    token,
    async close() {
      clearInterval(sweep);
      await Promise.all([...sessions.values()].map((session) => session.close()));
      for (const ws of sockets.clients) ws.terminate();
      visitors.forEach(forgetVisitor);
      await new Promise<void>((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      });
    },
  };
}

function hasToken(request: IncomingMessage, token: string): boolean {
  const given = Buffer.from(new URL(request.url ?? "/", "http://localhost").searchParams.get("token") ?? "");
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readUpload(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_FILE_BYTES * 2) throw new DocumentError("size");
    // Keep one byte too many, so the reader reports the file as too large.
    if (size <= MAX_FILE_BYTES + chunk.length) chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Turns a typed PDF into text for the notes box. It is read on this computer and never uploaded. */
async function receiveNotes(request: IncomingMessage, response: ServerResponse, client: SarvamClient) {
  const text = await readUpload(request)
    .then((data) => readDocument(data, "notes", { client, allowUpload: false, signal: AbortSignal.timeout(30_000) }))
    .then(({ clauses }) => clauses.map((clause) => clause.text).join("\n"), () => null);
  if (response.destroyed) return;
  response.writeHead(text === null ? 422 : 200, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" }).end(text ?? "");
}

async function receiveDocument(request: IncomingMessage, response: ServerResponse, desk: LegalDesk) {
  try {
    const data = await readUpload(request);
    const query = new URL(request.url ?? "/", "http://localhost").searchParams;
    await desk.open(data, query.get("name") ?? "", query.get("send") === "yes");
    response.writeHead(204, HEADERS).end();
  } catch (error) {
    if (!response.destroyed) {
      response.writeHead(500, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" })
        .end(error instanceof Error ? error.message.split("\n")[0] : "The document could not be read");
    }
  }
}

/** A notice, or a file for a case. A problem the user can fix is sent back as its name. */
async function receiveEvidence(path: string, request: IncomingMessage, response: ServerResponse, desk: LegalDesk) {
  const query = new URL(request.url ?? "/", "http://localhost").searchParams;
  const [name, send] = [query.get("name") ?? "", query.get("send")];
  const arrived = ARRIVALS.find((way) => way === query.get("arrived"));
  const problem = await (async () => {
    const data = await readUpload(request);
    if (path === "/case") await desk.addToCase(data, name, send === "yes" || send === "skip" ? send : "no");
    else if (path === "/compare") await desk.compareWith(data, name, send === "yes");
    else if (arrived) await desk.openNotice(data, name, send === "yes", arrived);
  })().then(() => null, (error: unknown) => (error instanceof DocumentError ? error.problem : "failed"));
  if (response.destroyed) return;
  response.writeHead(problem ? 422 : 204, { ...HEADERS, "Content-Type": "text/plain" }).end(problem ?? undefined);
}

/** Sends a saved file as a download, or inline for playing. Supports ranges, which browsers need for skipping through a video. */
async function sendFile(request: IncomingMessage, response: ServerResponse, file: string, inline: boolean) {
  const size = (await stat(file).catch(() => null))?.size;
  if (!size) return void response.writeHead(404, HEADERS).end();
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end) return void response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
  response.writeHead(range ? 206 : 200, {
    ...HEADERS, "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(basename(file))}`,
    "Accept-Ranges": "bytes", "Content-Length": end - start + 1,
    ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
  });
  createReadStream(file, { start, end }).on("error", () => response.destroy()).pipe(response);
}

class Session {
  private readonly ws: WebSocket;
  private readonly options: ServerOptions;
  readonly client: SarvamClient;
  private settings: Omit<Extract<FromUi, { type: "settings" }>, "type">;
  private stats: Stats = emptyStats();
  private task: { cancel: AbortController; link: VoiceLink; language: string } | null = null;
  private running: Promise<void> = Promise.resolve();
  private browser: AgentBrowser | null = null;
  /** False while a desktop app is in use. */
  private onWebsite = false;
  private readonly desktop: Desktop;
  /** The video made by the latest task, the only one the page can load. */
  video: string | null = null;
  readonly desk: LegalDesk;
  private tab: Tab = "home";
  private speech = new AbortController();
  private receipt: Receipt | null = null;
  private looking: Promise<void> | null = null;
  private lookAgain = false;
  private listening: AbortController | null = null;
  private readonly visitor: Visitor;
  private readonly shared: Shared | null;
  private closing: Promise<void> | null = null;

  constructor(ws: WebSocket, options: ServerOptions, visitor: Visitor, shared: Shared | null) {
    this.ws = ws;
    this.options = options;
    this.visitor = visitor;
    this.shared = shared;
    const { folder } = visitor;
    this.desktop = options.desktop ?? new GnomeDesktop();
    this.settings = { readBack: false, showWindow: false, site: options.site, language: "hi-IN", notes: "" };
    this.client = new SarvamClient(options.apiKey, (call) => this.count(call), options.fetchFn, () => this.charge());
    this.desk = new LegalDesk({
      client: this.client, apiKey: options.apiKey, liveUrl: options.liveUrl, folder: folder ?? options.legalFolder, desktop: this.desktop,
      share: (path) => share(visitor, path), liveMaxMs: shared?.quotas.maxLiveMs,
      send: (message) => {
        if (message.type === "tab") this.tab = message.tab;
        this.send(message);
      },
      say: (text, language) => this.say(text, language),
      language: () => this.settings.language,
      kanoonToken: options.kanoonToken, fetchFn: options.fetchFn,
    });
    ws.on("message", (raw, isBinary) => {
      if (shared && !shared.limiter.allow(`messages ${visitor.ip}`, 120, 60_000)) return this.warn("You're going too fast. Please wait a minute.");
      if (isBinary) return this.desk.liveAudio(raw as Buffer);
      const message = parseMessage(String(raw));
      if (!message) return this.send({ type: "notice", text: "The page sent something unexpected" });
      this.receive(message).catch((error: unknown) => {
        this.send({ type: "notice", text: error instanceof Error ? error.message : String(error) });
      });
    });
    this.send({ type: "ready", version: VERSION, site: options.site, desktop: !shared && !options.lan, shared: !!shared });
    void loadContact(this.contactFile).then((contact) => this.send({ type: "contact", contact }));
  }

  private get contactFile(): string | undefined {
    return this.visitor.folder ? join(this.visitor.folder, "contact.json") : this.options.contactFile;
  }

  warn(text: string) {
    this.send({ type: "notice", text });
  }

  /** Stops a billable call that would go over a limit, and says why. */
  private charge() {
    try {
      this.shared?.meter.before(this.visitor.usage, this.visitor.ip);
    } catch (error) {
      if (error instanceof QuotaError) this.warn(error.message);
      throw error;
    }
  }

  /** Limits things that cost the server CPU or another service, per network. */
  private allow(what: string, limit: number, windowMs: number): boolean {
    const ok = !this.shared || this.shared.limiter.allow(`${what} ${this.visitor.ip}`, limit, windowMs);
    if (!ok) this.warn("You've reached the limit for that. Please try again later.");
    return ok;
  }

  disconnect(code: number, reason: string) {
    this.ws.close(code, reason);
    void this.close();
  }

  close(): Promise<void> {
    return (this.closing ??= this.shutDown());
  }

  private async shutDown() {
    this.listening?.abort();
    this.speech.abort();
    this.task?.cancel.abort();
    await this.desk.close();
    await this.running;
    await this.browser?.close().catch(() => {});
    this.browser = null;
    this.desktop.close();
  }

  private async receive(message: FromUi) {
    if (["form-save", "case-save", "save-deadlines", "problem-reminders", "receipt"].includes(message.type) && !this.allow("save", 20, 600_000)) return;
    if (message.type === "find-judgments" && !this.allow("judgments", 15, 3_600_000)) return;
    if (message.type === "live-start" && this.shared) {
      if (!this.allow("live", 12, 3_600_000)) return this.send({ type: "live", state: "off" });
      // Live transcription goes straight to Sarvam, so it is counted here.
      this.charge();
    }
    switch (message.type) {
      case "settings":
        this.settings = {
          readBack: message.readBack, showWindow: message.showWindow, language: message.language, notes: message.notes, site: message.site.trim() || this.options.site,
        };
        return;
      case "script":
        if (message.yes !== null) this.speech.abort();
        this.task?.link.editScript(message.id, { sentences: message.sentences, labels: message.labels }, message.yes);
        return;
      case "show-video":
        if (this.video) await this.desktop.launch("nautilus", ["--select", this.video]);
        return;
      case "receipt": {
        if (!this.receipt) return;
        const save = this.options.saveReceipt ?? (this.shared ? (receipt: Receipt) => saveReceipt(receipt, this.visitor.folder) : openReceipt);
        const file = await save(this.receipt);
        return this.send({ type: "receipt-saved", file: share(this.visitor, file) });
      }
      case "tab":
        this.tab = message.tab;
        return;
      case "forget-document": return this.desk.forget();
      case "live-start": return this.desk.startLive();
      case "live-stop": return this.desk.stopLive(true, message.speak);
      case "form-start": return this.desk.startForm(message.form, message.language);
      case "form-language": return this.desk.setLanguage(message.language);
      case "form-set": return this.desk.setField(message.key, message.value);
      case "form-save": return this.desk.save(message.text);
      case "form-close": return this.desk.closeForm();
      case "show-saved": return this.desk.showSaved();
      case "find-traps": return this.desk.findTraps();
      case "find-deadlines": return this.desk.findDeadlines();
      case "find-protections": return this.desk.findProtections();
      case "find-judgments": return this.desk.findJudgments();
      case "problem-set": return this.desk.setProblem(message);
      case "problem-draft": return this.desk.draftProblem();
      case "problem-reminders": return this.desk.saveProblemReminders();
      case "problem-case": return this.desk.caseFromProblem();
      case "problem-clear": return this.desk.clearProblem();
      case "contact-save": return this.send({ type: "contact", contact: await saveContact(message.name, message.phone, this.contactFile) });
      case "deadline-date": return this.desk.setDeadline(message.of, message.id, message.date);
      case "save-deadlines": return this.desk.saveDeadlines(message.of);
      case "confirm-start": return this.desk.startConfirm(message.picks, message.language);
      case "forget-notice": return this.desk.forgetNotice();
      case "case-open": return this.desk.openCase();
      case "case-close": return this.desk.closeCase();
      case "case-remove": return this.desk.removeFromCase(message.id);
      case "case-build": return this.desk.buildCase(message.story);
      case "case-save": return this.desk.saveCase(message.name, message.story, message.events, message.language);
      case "cancel":
        this.desk.stop();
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
    if (this.tab !== "tasks") {
      const cancelled = (error: unknown) => error instanceof Error && error.name === "AbortError";
      this.desk.hear(this.tab, text, language).then((task) => {
        if (task === null) return;
        this.tab = "tasks";
        this.send({ type: "tab", tab: "tasks" });
        this.hear(task, language, null);
      }).catch((error: unknown) => {
        if (!cancelled(error)) this.send({ type: "notice", text: error instanceof Error ? error.message : String(error) });
      });
      return;
    }
    if (this.options.lan) return this.send({ type: "notice", text: "Other tasks work only on the computer itself." });
    if (this.task) return this.send({ type: "notice", text: "A task is already running. Stop it first." });
    if (this.shared) {
      if (!this.allow("task", 10, 3_600_000)) return;
      if (!this.shared.tasks.tryTake()) return this.warn("The server is busy with other visitors' tasks. Please try again in a minute.");
    }
    this.running = this.run(text, language).finally(() => this.shared?.tasks.free());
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
    this.video = null;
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
      const places = this.places(language);
      const place = this.startPlace();
      const surface = await places.open(place);
      if (!surface) throw new Error(phrase(language, "failed"));
      if (cancel.signal.aborted) throw new Error("Stopped by the user");
      const result = await runTask({
        instruction, language, surface, places, place, planner: sarvamPlanner(this.client),
        checkRequest: sarvamRequestCheck(this.client),
        profile: this.options.profile, user, signal: cancel.signal,
        makeVideo: async () => {
          this.video = await makeVideo({
            client: this.client, browser: this.browser!, instruction, language, profile: this.options.profile,
            signal: cancel.signal, folder: this.visitor.folder ?? this.options.videoFolder, notes: this.settings.notes,
            onStage: (stage) => { this.send({ type: "stage", stage }); this.look(); },
            approve: (request) => untilStopped(link.approve(request), cancel.signal),
            review: (review) => untilStopped(link.review(review), cancel.signal),
          });
          return this.video;
        },
      });
      const done = approved as Approval | null;
      if (result.status === "completed" && done) {
        this.receipt = { site: done.site, summary: result.summary, values: done.values, time: new Date() };
      }
      this.look();
      this.send({ type: "result", status: result.status, summary: result.summary, receipt: !!this.receipt,
        video: this.video ? share(this.visitor, this.video) : null });
      if (result.status === "completed") link.speakSafely(result.summary, "done");
      else say(result.status);
    } catch (error) {
      const summary = error instanceof Error ? error.message.split("\n")[0]! : String(error);
      this.send({ type: "result", status: "failed", summary, receipt: false, video: null });
      say("failed");
    } finally {
      this.task = null;
    }
  }

  private places(language: string): Places {
    const { site: demoSite, notesFolder } = this.options;
    const site = this.settings.site;
    const listed = site.startsWith("app:") || [demoSite, WIKIPEDIA].includes(site);
    if (!listed && this.shared && this.options.customSites === false) throw new Error("Only the demo form and Wikipedia can be used here.");
    const places = createPlaces({
      desktop: this.desktop, demoSite, notesFolder, allowDesktop: !this.shared && !this.options.lan,
      ownSite: listed ? null : siteUrl(site, language),
      openSite: async (url) => {
        await this.browser?.close().catch(() => {});
        // The demo form is served by this computer itself. Every other website must be a public one.
        const publicOnly = !!this.shared && url !== demoSite;
        if (publicOnly) await assertPublicUrl(url);
        return (this.browser = await AgentBrowser.open(url, {
          publicOnly,
          headless: this.options.headless ?? !this.settings.showWindow,
        }));
      },
    });
    return {
      names: places.names,
      open: async (name) => {
        const surface = await places.open(name);
        if (surface) {
          this.onWebsite = surface === this.browser;
          if (this.onWebsite) this.look();
          else this.send({ type: "view-closed" });
        }
        return surface;
      },
    };
  }

  /** What is selected on the page: an app such as "app:Calculator", or a website. */
  private startPlace(): string {
    const { site } = this.settings;
    if (site.startsWith("app:") && !this.shared) return site.slice(4);
    return site === this.options.site ? "Demo form" : site === WIKIPEDIA ? "Wikipedia" : "Chosen website";
  }

  /** Sends a fresh picture, taking one at a time and always ending with the latest state. */
  private look() {
    this.lookAgain = true;
    this.looking ??= (async () => {
      while (this.lookAgain) {
        this.lookAgain = false;
        const image = this.onWebsite ? await this.browser?.picture() : null;
        // The agent may have moved to an app while the picture was taken.
        if (image && this.onWebsite) this.send({ type: "view", image });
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
      (error: unknown) => {
        if (!speech.signal.aborted && !(error instanceof QuotaError)) this.send({ type: "notice", text: "The voice reply isn't available right now" });
      },
    );
  }

  private count(call: CallStats) {
    this.stats.sarvamMs += call.ms;
    this.shared?.meter.record(this.visitor.usage, this.visitor.ip, call.inputTokens + call.outputTokens);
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

export function siteUrl(site: string, language: string): string {
  const scheme = /^([a-z][a-z\d+.-]*):(?!\d)/i.exec(site)?.[1]?.toLowerCase();
  const url = URL.parse(scheme ? site : `https://${site}`);
  const web = (!scheme || scheme === "http" || scheme === "https") && !/^[/~.\\]/.test(site);
  // A real address has a dot in its name, apart from this computer's own test servers.
  if (!web || !url || !(url.hostname.includes(".") || url.hostname === "localhost")) {
    throw new Error(phrase(language, "notWeb"));
  }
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
  const of = data.of === "document" || data.of === "notice";
  const written = data.language === "en" || data.language === "hi";
  const valid =
    data.type === "settings" ? typeof data.readBack === "boolean" && typeof data.showWindow === "boolean" && text("site") && text("language") && text("notes") &&
      (data.site as string).length <= 2_048 && (data.language as string).length <= 32 && (data.notes as string).length <= 20_000
    : data.type === "audio" ? text("data") && (data.data as string).length <= 2_500_000 && reply
    : data.type === "text" ? text("text") && (data.text as string).length <= 5_000 && reply
    : data.type === "script" ? id(data.id) && (data.yes === null || typeof data.yes === "boolean") &&
      [data.sentences, data.labels].every((list) => Array.isArray(list) && list.length <= 200 && list.every((line) => typeof line === "string" && line.length <= 1000))
    : data.type === "approve" ? id(data.id) && typeof data.yes === "boolean"
    : data.type === "tab" ? TABS.some((tab) => tab === data.tab)
    : data.type === "live-stop" ? typeof data.speak === "boolean"
    : data.type === "form-start" ? FORM_KINDS.some((kind) => kind === data.form) && (data.language === "en" || data.language === "hi")
    : data.type === "form-language" ? data.language === "en" || data.language === "hi"
    : data.type === "form-set" ? text("key") && (data.key as string).length <= 200 && text("value") && (data.value as string).length <= 5_000
    : data.type === "form-save" ? text("text") && (data.text as string).length <= 40_000
    : data.type === "deadline-date" ? of && id(data.id) && text("date") && (data.date as string).length <= 20
    : data.type === "save-deadlines" ? of
    : data.type === "problem-set" ? CATEGORIES.some((category) => category === data.category) && text("party") && (data.party as string).length <= 500 &&
      text("date") && (data.date as string).length <= 20 && typeof data.amount === "number"
    : data.type === "contact-save" ? text("name") && (data.name as string).length <= 200 && text("phone") && (data.phone as string).length <= 100
    : data.type === "confirm-start" ? Array.isArray(data.picks) && data.picks.length <= 200 && data.picks.every(id) && written
    : data.type === "case-remove" ? id(data.id)
    : data.type === "case-build" ? text("story") && (data.story as string).length <= 20_000
    : data.type === "case-save" ? text("name") && (data.name as string).length <= 200 && text("story") && (data.story as string).length <= 20_000 && written &&
      Array.isArray(data.events) && data.events.length <= 200 && data.events.every((event) =>
      typeof event === "object" && event !== null && id(event.source) &&
      typeof event.date === "string" && event.date.length <= 20 &&
      typeof event.what === "string" && event.what.length <= 2_000 &&
      typeof event.quote === "string" && event.quote.length <= 2_000)
    : ["find-traps", "find-protections", "find-judgments", "problem-draft", "problem-reminders", "problem-case", "problem-clear", "find-deadlines", "forget-notice", "case-open", "case-close", "forget-document", "live-start", "form-close", "show-saved"].includes(data.type as string) || data.type === "cancel" || data.type === "receipt" || data.type === "show-video";
  return valid ? (data as unknown as FromUi) : null;
}
