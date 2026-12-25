/**
 * Lightweight in-memory sliding-window rate limiter for API routes
 * (auth-restaurant, email-otp) to protect Gmail quota & prevent brute-force/spam.
 */

interface BucketEntry {
  hits: number[];
}

const buckets = new Map<string, BucketEntry>();
const MAX_BUCKETS = 10_000;

export interface RateLimitConfig {
  key: string;
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkSlidingRateLimit(config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  const cutoff = now - config.windowMs;

  if (buckets.size > MAX_BUCKETS) {
    for (const [k, v] of buckets.entries()) {
      const fresh = v.hits.filter((ts) => ts > cutoff);
      if (fresh.length === 0) buckets.delete(k);
    }
  }

  const entry = buckets.get(config.key) || { hits: [] };
  const activeHits = entry.hits.filter((ts) => ts > cutoff);

  if (activeHits.length >= config.maxRequests) {
    const oldest = activeHits[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + config.windowMs - now) / 1000));
    buckets.set(config.key, { hits: activeHits });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec,
    };
  }

  activeHits.push(now);
  buckets.set(config.key, { hits: activeHits });
  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - activeHits.length),
    retryAfterSec: 0,
  };
}

export function checkMultiWindowRateLimit(
  checks: RateLimitConfig[]
): RateLimitResult {
  for (const cfg of checks) {
    const res = checkSlidingRateLimit(cfg);
    if (!res.allowed) return res;
  }
  return { allowed: true, remaining: 1, retryAfterSec: 0 };
}
