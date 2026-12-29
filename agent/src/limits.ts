/**
 * Abuse, cost and concurrency guardrails for a shared deployment.
 * Plain in-memory bookkeeping: one server process, no database needed.
 */

export class QuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuotaError";
  }
}

export interface QuotaConfig {
  /** Chat tokens a single visitor may use. */
  sessionTokens: number;
  /** All Sarvam calls a single visitor may make (chat, speech, documents). */
  sessionCalls: number;
  /** Chat tokens one IP may use in a UTC day. */
  ipDailyTokens: number;
  ipDailyCalls: number;
  /** Whole-server spend per UTC day. */
  globalDailyTokens: number;
  globalDailyCalls: number;
  /** Document / case / notice uploads per visitor session. */
  uploadsPerSession: number;
  /** Uploads one IP address and the whole server may handle per UTC day. */
  ipDailyUploads: number;
  globalDailyUploads: number;
  /** Longest single live-listening session. */
  maxLiveMs: number;
  /** Concurrent browser-agent tasks across the whole server. */
  maxTasks: number;
  /** Active visitors across the whole server. */
  maxVisitors: number;
  /** Active visitors from one IP address. */
  maxVisitorsPerIp: number;
  visitorIdleMs: number;
  visitorMaxAgeMs: number;
}

const int = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

export function quotaConfig(env: NodeJS.ProcessEnv = process.env): QuotaConfig {
  return {
    sessionTokens: int(env.SESSION_TOKEN_LIMIT, 150_000),
    sessionCalls: int(env.SESSION_CALL_LIMIT, 300),
    ipDailyTokens: int(env.IP_DAILY_TOKEN_LIMIT, 500_000),
    ipDailyCalls: int(env.IP_DAILY_CALL_LIMIT, 1_200),
    globalDailyTokens: int(env.GLOBAL_DAILY_TOKEN_LIMIT, 4_000_000),
    globalDailyCalls: int(env.GLOBAL_DAILY_CALL_LIMIT, 8_000),
    uploadsPerSession: int(env.SESSION_UPLOAD_LIMIT, 12),
    ipDailyUploads: int(env.IP_DAILY_UPLOAD_LIMIT, 60),
    globalDailyUploads: int(env.GLOBAL_DAILY_UPLOAD_LIMIT, 600),
    maxLiveMs: int(env.LIVE_MAX_MINUTES, 10) * 60_000,
    maxTasks: int(env.MAX_TASKS, 2),
    maxVisitors: int(env.MAX_VISITORS, 40),
    maxVisitorsPerIp: int(env.MAX_VISITORS_PER_IP, 8),
    visitorIdleMs: int(env.VISITOR_IDLE_MINUTES, 30) * 60_000,
    visitorMaxAgeMs: int(env.VISITOR_MAX_AGE_MINUTES, 240) * 60_000,
  };
}

/** Sliding-window counters, keyed by IP / session / route. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  private lastSweep = 0;
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) { this.now = now; }

  /** Records one hit and says whether it is within `limit` in the last `windowMs`. */
  allow(key: string, limit: number, windowMs: number): boolean {
    const now = this.now();
    this.sweep(now, windowMs);
    const list = this.hits.get(key) ?? [];
    while (list.length && list[0]! <= now - windowMs) list.shift();
    if (list.length >= limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(now);
    this.hits.set(key, list);
    return true;
  }

  /** Removes expired windows so an attacker can't grow memory forever. */
  private sweep(now: number, windowMs: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [key, list] of this.hits) {
      if (!list.length || list[list.length - 1]! <= now - Math.max(windowMs, 3_600_000)) this.hits.delete(key);
    }
  }
}

export interface SessionUsage {
  tokens: number;
  calls: number;
  uploads: number;
}

export const freshUsage = (): SessionUsage => ({ tokens: 0, calls: 0, uploads: 0 });

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}k` : String(n));

/** Checks and counts model spend against a visitor, their IP and the whole server. */
export class SpendMeter {
  private day = "";
  private global: SessionUsage = freshUsage();
  private readonly byIp = new Map<string, SessionUsage>();
  private readonly config: QuotaConfig;
  private readonly now: () => number;

  constructor(config: QuotaConfig, now: () => number = () => Date.now()) {
    this.config = config;
    this.now = now;
  }

  /** Call before sending a request to Sarvam. Counts it, or throws QuotaError when a limit is hit. */
  before(usage: SessionUsage, ip: string): void {
    this.rollover();
    const ipUsage = this.ipUsage(ip);
    if (usage.calls >= this.config.sessionCalls) {
      throw new QuotaError("This session has used its usage allowance. Please come back later.");
    }
    if (usage.tokens >= this.config.sessionTokens) {
      throw new QuotaError(`This session has used its ${short(this.config.sessionTokens)} token allowance. Please come back later.`);
    }
    if (ipUsage.tokens >= this.config.ipDailyTokens || ipUsage.calls >= this.config.ipDailyCalls) {
      throw new QuotaError("This network has reached today's usage limit. Please try again tomorrow.");
    }
    if (this.global.tokens >= this.config.globalDailyTokens || this.global.calls >= this.config.globalDailyCalls) {
      throw new QuotaError("The shared demo has reached its daily usage limit. Please try again tomorrow.");
    }
    // Counted now, not afterwards, so requests sent together can't all slip under the limit.
    for (const each of [usage, ipUsage, this.global]) each.calls += 1;
  }

  /** Call after a chat reply with its prompt plus completion tokens. */
  record(usage: SessionUsage, ip: string, tokens: number) {
    this.rollover();
    for (const each of [usage, this.ipUsage(ip), this.global]) each.tokens += tokens;
  }

  /** Counts an upload against the visitor, their network and the day, or throws when a limit is hit. */
  upload(usage: SessionUsage, ip = "unknown"): void {
    this.rollover();
    const ipUsage = this.ipUsage(ip);
    if (usage.uploads >= this.config.uploadsPerSession) throw new QuotaError("This session has reached its upload limit.");
    if (ipUsage.uploads >= this.config.ipDailyUploads) throw new QuotaError("This network has reached today's upload limit. Please try again tomorrow.");
    if (this.global.uploads >= this.config.globalDailyUploads) throw new QuotaError("The shared demo has reached today's upload limit. Please try again tomorrow.");
    usage.uploads += 1;
    ipUsage.uploads += 1;
    this.global.uploads += 1;
  }

  private ipUsage(ip: string): SessionUsage {
    let found = this.byIp.get(ip);
    if (!found) this.byIp.set(ip, (found = freshUsage()));
    return found;
  }

  private rollover() {
    const today = dayKey(this.now());
    if (today === this.day) return;
    this.day = today;
    this.global = freshUsage();
    this.byIp.clear();
  }
}

/** Small counting semaphore for expensive jobs (browser tasks, videos). */
export class Slots {
  private used = 0;
  private readonly max: number;
  constructor(max: number) { this.max = max; }

  tryTake(): boolean {
    if (this.used >= this.max) return false;
    this.used++;
    return true;
  }

  free(): void {
    if (this.used > 0) this.used--;
  }

  get active(): number {
    return this.used;
  }
}
