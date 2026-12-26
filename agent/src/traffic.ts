import { setTimeout as wait } from "node:timers/promises";
import type { Page, Request, Response, WebSocket } from "playwright";

/** One direction of one connection. Holds names only, never the values that were sent. */
export interface Flow {
  id: string;
  /** Such as "example.com/engine". */
  place: string;
  way: "sends" | "receives";
  live: boolean;
  count: number;
  /** Message types, such as "state.snapshot", with the step after which each first appeared. */
  names: { name: string; after: string }[];
  fields: string[];
}

const TRACKERS = /(^|\.)(google-analytics|googletagmanager|doubleclick|facebook|hotjar|segment|sentry|clarity|mixpanel|amplitude|posthog)\./i;
const TYPE_KEYS = ["type", "event", "action", "op", "method", "topic", "kind"];
/** Real field names look like this. Names, numbers and IDs used as keys mostly don't. */
const NAME = /^[A-Za-z][A-Za-z_]{1,30}$/;
const TYPE_NAME = /^[A-Za-z][A-Za-z_.:/-]{1,40}$/;
const MAX_BODY = 1_000_000;
const MAX_NAMES = 12;
/** Connection checks say nothing about how a website works. */
const DULL = /^(ping|pong|ack|heartbeat|keep-?alive|hello|ok)$/i;

/** Watches what a page sends and receives. Attach it before the page loads. */
export class Traffic {
  /** What the user would call the current step, such as a button's name. */
  step = "opening the page";
  private readonly found = new Map<string, Flow>();
  private readonly page: Page;
  private stopped = false;
  private readonly loading = new Set<Request>();
  private lastChange = performance.now();

  constructor(page: Page) {
    this.page = page;
    page.on("websocket", this.onSocket);
    page.on("request", this.onRequest);
    page.on("response", this.onResponse);
    page.on("requestfinished", this.onDone);
    page.on("requestfailed", this.onDone);
  }

  stop() {
    this.stopped = true;
    this.page.off("websocket", this.onSocket);
    this.page.off("request", this.onRequest);
    this.page.off("response", this.onResponse);
    this.page.off("requestfinished", this.onDone);
    this.page.off("requestfailed", this.onDone);
  }

  /** Waits until nothing has been loading for a moment. */
  async quiet(limit: number, signal: AbortSignal) {
    const end = performance.now() + limit;
    while (performance.now() < end && (this.loading.size || performance.now() - this.lastChange < 1_000)) await wait(100, undefined, { signal });
  }

  private onDone = (request: Request) => {
    this.loading.delete(request);
    this.lastChange = performance.now();
  };

  /** The busiest connections that carry readable data. */
  flows(): Flow[] {
    return [...this.found.values()].filter(({ names, fields }) => names.length || fields.length)
      .sort((a, b) => Number(b.live) - Number(a.live) || b.count - a.count).slice(0, 8)
      .map((flow, i) => ({ ...flow, id: `F${i + 1}` }));
  }

  private onSocket = (socket: WebSocket) => {
    const place = placeOf(socket.url());
    if (!place) return;
    socket.on("framesent", ({ payload }) => this.add(place, "sends", true, payload));
    socket.on("framereceived", ({ payload }) => this.add(place, "receives", true, payload));
  };

  private onRequest = (request: Request) => {
    this.loading.add(request);
    this.lastChange = performance.now();
    const place = ["fetch", "xhr"].includes(request.resourceType()) ? placeOf(request.url()) : null;
    const body = place && request.postData();
    if (body) this.add(place, "sends", false, body);
  };

  private onResponse = (response: Response) => {
    const type = response.headers()["content-type"] ?? "";
    const place = type.includes("json") ? placeOf(response.url()) : null;
    if (place) response.text().then((body) => this.add(place, "receives", false, body), () => {});
  };

  private add(place: string, way: Flow["way"], live: boolean, payload: string | Buffer) {
    if (this.stopped) return;
    const key = `${way} ${live} ${place}`;
    const flow = this.found.get(key) ?? { id: "", place, way, live, count: 0, names: [], fields: [] };
    this.found.set(key, flow);
    flow.count++;
    if (typeof payload !== "string" || payload.length > MAX_BODY) return;
    // A busy connection repeats itself, so most messages needn't be read.
    if (flow.count > 200 && flow.count % 20) return;
    const { name, fields } = describe(payload);
    if (name && !DULL.test(name) && flow.names.length < MAX_NAMES && !flow.names.some((known) => known.name === name)) flow.names.push({ name, after: this.step });
    if (!DULL.test(name)) for (const field of fields) if (flow.fields.length < MAX_NAMES && !flow.fields.includes(field)) flow.fields.push(field);
  }
}

function placeOf(address: string): string | null {
  const url = URL.parse(address);
  if (!url || !/^(https?|wss?):$/.test(url.protocol) || TRACKERS.test(`.${url.hostname}`)) return null;
  // Parts with digits or long codes are usually someone's ID.
  const path = url.pathname.split("/").filter(Boolean).slice(0, 4).map((part) => (/^[a-z][a-z_.-]{0,24}(v\d)?$/i.test(part) || /^v\d$/.test(part) ? part : "…"));
  return [url.host, ...path].join("/");
}

function describe(payload: string): { name: string; fields: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return { name: "", fields: [] };
  }
  if (Array.isArray(data)) data = data[0];
  if (typeof data !== "object" || data === null) return { name: "", fields: [] };
  const record = data as Record<string, unknown>;
  const name = TYPE_KEYS.map((key) => record[key]).find((value) => typeof value === "string" && TYPE_NAME.test(value)) as string | undefined;
  const skip = new Set([...TYPE_KEYS, "id", "seq", "requestId", "version", "timestamp"]);
  const outer = Object.keys(record).filter((key) => NAME.test(key) && !skip.has(key));
  // "state: { users, paths }" says more with the inner names.
  const inner = outer.flatMap((key) => {
    const value = record[key];
    return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.keys(value).filter((part) => NAME.test(part) && !skip.has(part)) : [];
  });
  return { name: name ?? "", fields: inner.length ? inner : outer };
}

export function describeFlows(flows: Flow[]): string {
  return flows.map(({ id, place, way, live, count, names, fields }) =>
    `${id}: the page ${way} data ${way === "sends" ? "to" : "from"} ${place} (${live ? "live connection" : "web request"}, ${count > 20 ? "many times" : "a few times"}). ` +
    `${names.length ? `Message types: ${names.map(({ name, after }) => `${name} (first after: ${after})`).join(", ")}. ` : ""}Fields: ${fields.join(", ") || "none"}.`).join("\n");
}
