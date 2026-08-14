/**
 * api/_rateLimit.js — a per-IP request cap for the two endpoints.
 *
 * Not a route: the leading underscore keeps Vercel from serving it.
 *
 * ## What this is honestly worth
 *
 * The counters live in a plain Map in one process's memory, and that is the
 * whole limitation. On Vercel each serverless instance gets its own copy, so:
 *
 *   - Vercel running four warm instances means roughly four times the limit,
 *     because a caller's requests are spread across instances that cannot see
 *     each other's counts.
 *   - A cold start begins with an empty Map, so the limit resets at a moment
 *     nobody controls or can observe.
 *   - Nothing is shared, persisted, or coordinated. Two people behind one NAT
 *     share a bucket; one person on mobile data may not.
 *
 * So this is a speed bump against an accidental loop or a bored visitor holding
 * down Enter, not a wall against anyone deliberate. Real enforcement needs state
 * outside the instance — Upstash or Vercel KV, one `INCR` with a TTL. That is a
 * dependency and a service, which is why it is not here.
 *
 * The limits are deliberately tight. A person writing a thoughtful explanation
 * cannot exceed ten messages a minute, so the cost of being too strict is that
 * the author trips it while testing, and the cost of being too loose is that the
 * cap does nothing once it is multiplied by the instance count.
 */

import { FriendlyError } from './_claude.js';

/** ip -> { count, resetAt }, keyed per endpoint so the two caps are separate. */
const buckets = new Map();

/**
 * Sweep expired entries once the Map gets large. Without this, a long-lived
 * instance holds one entry per IP it has ever seen, forever.
 */
const SWEEP_THRESHOLD = 5000;

/**
 * Throw a friendly 429 if this IP has used up its allowance.
 *
 * @param {object} req
 * @param {{limit: number, windowMs: number, label: string}} config
 */
export function enforceRateLimit(req, { limit, windowMs, label }) {
  const now = Date.now();
  const key = `${label}:${clientIp(req)}`;
  const bucket = buckets.get(key);

  // No bucket, or the window has rolled over: start a fresh one.
  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size > SWEEP_THRESHOLD) sweep(now);
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  bucket.count += 1;

  if (bucket.count > limit) {
    const seconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    throw new FriendlyError(
      429,
      `Your sapling needs a breather — that was a lot at once. Try again in ${seconds}s.`,
    );
  }
}

/**
 * Behind Vercel the socket address is the proxy, so the caller is the first
 * entry of x-forwarded-for. Falling back to 'unknown' means every unidentifiable
 * caller shares one bucket, which is stricter than letting them through.
 */
function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return String(forwarded[0]).trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

function sweep(now) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}
