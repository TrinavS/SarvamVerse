/** One record per browser on a public deployment: its own files, usage and connection. Kept in memory. */
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { freshUsage, type SessionUsage } from "./limits.ts";
import type { SavedFile } from "./protocol.ts";

const COOKIE = "sv";

export interface Visitor {
  ip: string;
  usage: SessionUsage;
  /** Where this visitor's files are written. Undefined on a private, single-user server. */
  folder: string | undefined;
  files: Map<string, string>;
  uploading: boolean;
  /** When a connection was last open. */
  seen: number;
}

export function newVisitor(ip: string, isolated: boolean): Visitor {
  return {
    ip, usage: freshUsage(), files: new Map(), uploading: false, seen: Date.now(),
    folder: isolated ? mkdtempSync(join(tmpdir(), "sarvamverse-visitor-")) : undefined,
  };
}

/** Lets the page download a file by a random id, so it never sees or chooses a path. */
export function share(visitor: Visitor, path: string): SavedFile {
  const id = randomBytes(18).toString("base64url");
  visitor.files.set(id, path);
  return { id, name: basename(path) };
}

export function forgetVisitor(visitor: Visitor) {
  visitor.files.clear();
  if (visitor.folder) rmSync(visitor.folder, { recursive: true, force: true });
}

export function visitorId(request: IncomingMessage): string | null {
  return new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{32})(?:;|$)`).exec(request.headers.cookie ?? "")?.[1] ?? null;
}

export function newCookie(secure: boolean): string {
  return `${COOKIE}=${randomBytes(24).toString("base64url")}; Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

/**
 * The visitor's address. Behind Render, Cloudflare sets CF-Connecting-IP. X-Forwarded-For can be
 * forged at its start, so only its last entry is used. Without a proxy, headers are ignored.
 */
export function clientIp(request: IncomingMessage, behindProxy: boolean): string {
  if (behindProxy) {
    const direct = request.headers["cf-connecting-ip"];
    const forwarded = String(request.headers["x-forwarded-for"] ?? "").split(",").at(-1)!.trim();
    const ip = (Array.isArray(direct) ? direct[0] : direct) || forwarded;
    if (ip) return ip.slice(0, 64);
  }
  return request.socket.remoteAddress ?? "unknown";
}
