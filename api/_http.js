/**
 * api/_http.js — request guards shared by both endpoints (Section 6c).
 *
 * Not a route: the leading underscore keeps Vercel from serving it.
 */

import { FriendlyError } from './_claude.js';

/** Section 6c: "reject bodies over reasonable size". */
const MAX_BODY_BYTES = 100_000;

/** Section 6c: "cap messages at 30 turns". */
export const MAX_TURNS = 30;

/**
 * POST-only, and not enormous.
 *
 * The size check reads Content-Length rather than measuring the parsed body,
 * because by the time the body is parsed the memory has already been spent.
 */
export function guardRequest(req) {
  if (req.method !== 'POST') {
    throw new FriendlyError(405, 'This endpoint only accepts POST.');
  }

  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > MAX_BODY_BYTES) {
    throw new FriendlyError(413, 'That is more than your sapling can take in at once.');
  }

  return req.body && typeof req.body === 'object' ? req.body : {};
}

/**
 * Keep only well-formed turns, then keep only the most recent MAX_TURNS.
 *
 * Trimming from the *end* rather than the start is deliberate: the recent turns
 * are the ones the next reply has to make sense of. The older ones are already
 * represented, loosely, by the session summaries passed in separately.
 */
export function sanitizeTurns(value) {
  const list = Array.isArray(value) ? value : [];

  const clean = list
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0,
    )
    .map((m) => ({ role: m.role, content: m.content.trim() }));

  return clean.slice(-MAX_TURNS);
}

/** One JSON error shape for both endpoints. */
export function sendError(res, err) {
  const status = err instanceof FriendlyError ? err.status : 500;

  if (!(err instanceof FriendlyError)) {
    console.error('[api] unexpected', err);
  }

  res.status(status).json({
    error:
      err instanceof FriendlyError ? err.message : 'Something went wrong on our side. Try again.',
  });
}
