import { isIPv4, isIPv6 } from "node:net";
import { GameplayProblem } from "./problem.js";

/**
 * Process-local bounded token buckets; keys contain verified subjects or source addresses.
 * Least recently used keys are evicted first, so a busy key cannot reset itself by flooding new ones.
 */
export class GameplayRates {
  private windows = new Map<string, number[]>();
  private buckets = new Map<string, { tokens: number; at: number }>();
  take(key: string, rate: number, burst: number) {
    const now = Date.now(),
      old = this.buckets.get(key),
      tokens = old
        ? Math.min(burst, old.tokens + ((now - old.at) * rate) / 1000)
        : burst;
    if (old) this.buckets.delete(key);
    else if (this.buckets.size >= 8192)
      this.buckets.delete(this.buckets.keys().next().value!);
    this.buckets.set(key, { tokens: Math.max(0, tokens - 1), at: now });
    if (tokens < 1) throw new GameplayProblem(429, "RATE_LIMITED");
  }
  /** A rolling cap on infrequent actions whose burst and hourly maximum are the same. */
  takeWindow(key: string, limit: number, durationMs: number) {
    this.refuseWindow(key, limit, durationMs);
    this.recordWindow(key, durationMs);
  }
  /** Throws once `limit` events were recorded in the window, without recording one. */
  refuseWindow(key: string, limit: number, durationMs: number, code = "RATE_LIMITED") {
    const now = Date.now();
    const history = (this.windows.get(key) ?? []).filter((at) => at > now - durationMs);
    if (history.length >= limit) {
      const retryAfter = Math.max(1, Math.ceil((history[0]! + durationMs - now) / 1000));
      throw new GameplayProblem(429, code, {}, retryAfter);
    }
  }
  recordWindow(key: string, durationMs: number) {
    const now = Date.now();
    const history = (this.windows.get(key) ?? []).filter((at) => at > now - durationMs);
    if (this.windows.has(key)) this.windows.delete(key);
    else if (this.windows.size >= 8192) this.windows.delete(this.windows.keys().next().value!);
    history.push(now);
    this.windows.set(key, history);
  }
}

/**
 * The key one client is limited by. IPv4 is one address; IPv6 is its /64, because one home or
 * phone is routinely handed a whole /64 and could otherwise rotate addresses past every limit.
 */
export function sourceKey(address: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  if (isIPv4(address) || !isIPv6(address)) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [],
    right = address.includes("::") && tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
