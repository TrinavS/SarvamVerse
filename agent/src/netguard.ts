/**
 * SSRF guard: user-supplied websites must be public internet addresses, never
 * loopback, private networks, link-local metadata services or local hostnames.
 */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [
  ["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["2001:db8::", 32],
  ["2001::", 32], ["2002::", 16], ["64:ff9b::", 96], ["100::", 64],
] as const) blocked.addSubnet(network, prefix, "ipv6");

/** True for addresses that are not ordinary public internet hosts. */
export function isPrivateAddress(address: string): boolean {
  const clean = address.replace(/^\[|\]$/g, "").split("%")[0]!;
  const family = isIP(clean);
  if (!family) return true;
  if (family === 4) return blocked.check(clean, "ipv4");
  // IPv4-mapped or IPv4-compatible IPv6 addresses are judged by their IPv4 part.
  const mapped = /^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(clean);
  if (mapped) return blocked.check(mapped[1]!, "ipv4");
  // Hex form of IPv4-mapped (e.g. ::ffff:7f00:1).
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(clean);
  if (hex) {
    const value = (parseInt(hex[1]!, 16) << 16) | parseInt(hex[2]!, 16);
    const ip = [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
    return blocked.check(ip, "ipv4");
  }
  return blocked.check(clean, "ipv6");
}

const BLOCKED_NAMES = new Set([
  "localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback",
  "metadata", "metadata.google.internal", "metadata.goog",
  "instance-data", "instance-data.ec2.internal", "kubernetes.default.svc",
]);
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".localdomain", ".home.arpa", ".lan", ".intranet", ".corp"];

/** Hostname rules that don't need DNS. */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (BLOCKED_NAMES.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (isIP(host)) return isPrivateAddress(host);
  return false;
}

export type Lookup = (hostname: string) => Promise<string[]>;
const defaultLookup: Lookup = async (hostname) =>
  (await lookup(hostname, { all: true, verbatim: true })).map(({ address }) => address);

const cache = new Map<string, { at: number; ok: boolean }>();
const CACHE_MS = 60_000;

/** Checks a hostname (not a full URL) by resolving all of its addresses. */
export async function isPublicWebsiteHost(hostname: string, resolve: Lookup = defaultLookup, now = Date.now()): Promise<boolean> {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (isBlockedHostname(host)) return false;
  const hit = cache.get(host);
  if (hit && now - hit.at < CACHE_MS) return hit.ok;
  let ok = false;
  try {
    const addresses = await resolve(host);
    ok = addresses.length > 0 && addresses.every((address) => !isPrivateAddress(address));
  } catch {
    ok = false;
  }
  if (cache.size > 2_000) cache.clear();
  cache.set(host, { at: now, ok });
  return ok;
}

export class UnsafeUrlError extends Error {
  constructor(message = "This website address is not allowed.") {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

/** Validates a URL for a browser visit: web scheme, public host, normal port, no credentials. */
export async function assertPublicUrl(raw: string, resolve: Lookup = defaultLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("That isn't a valid website address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new UnsafeUrlError();
  if (url.username || url.password) throw new UnsafeUrlError("Website addresses with a username or password are not allowed.");
  if (url.port && url.port !== "80" && url.port !== "443") throw new UnsafeUrlError("Only standard web ports 80 and 443 are allowed.");
  if (isBlockedHostname(url.hostname)) throw new UnsafeUrlError("Local and private website addresses are not allowed.");
  if (!(await isPublicWebsiteHost(url.hostname, resolve))) throw new UnsafeUrlError("This website can't be reached or points to a private address.");
  return url;
}

/** Sync literal check for a host, used in hot request paths before a DNS lookup. */
export function looksLocal(hostname: string): boolean {
  return isBlockedHostname(hostname);
}
