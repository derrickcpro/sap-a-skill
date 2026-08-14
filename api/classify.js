/**
 * POST /api/classify — decide whether a finished session grew a branch or a leaf.
 *
 * body:    { transcript: [{role, content}] }
 * returns: { type: "major" | "minor", summary: string }
 *
 * This endpoint never fails in a way that loses a session. Every failure path —
 * unreachable API, malformed JSON, a summary that came back as a number —
 * resolves to a valid classification. The caller saves whatever comes back.
 */

import { callClaude } from './_claude.js';
import { guardRequest, sanitizeTurns, sendError } from './_http.js';
import { enforceRateLimit } from './_rateLimit.js';

/**
 * Five a minute. This fires once per finished session, so a person cannot reach
 * five in a minute without abandoning four conversations. Stricter than chat
 * because it is the more expensive call and the rarer one.
 */
const RATE_LIMIT = { limit: 5, windowMs: 60_000, label: 'classify' };

/**
 * Statuses that mean "we declined to do the work", as opposed to "the work
 * failed". Those are the only ones that travel back as themselves — see the
 * catch block for why everything else becomes a `minor`.
 */
const DECLINED = new Set([405, 413, 429]);

/**
 * The stronger of the two models, on purpose. This call runs behind the 1.4s
 * farewell animation, so its latency is invisible, and "was this a breakthrough
 * or a small step?" is a genuine judgment about a whole conversation — the kind
 * of call worth paying for. It is also the one that shapes the tree
 * permanently: a misjudged major is a branch that never goes away.
 */
const MODEL = 'claude-sonnet-5';

// Thinking is ON by default on Sonnet 5, so it has to be switched off
// explicitly. `effort` is accepted on this model (it is not on Haiku 4.5).
const THINKING = { type: 'disabled' };
const EFFORT = 'low';

// Generous on purpose. The output is one small JSON object, but a truncated
// object is unparseable, and this call happens behind the farewell animation
// where nobody can feel the extra headroom.
const MAX_TOKENS = 1024;

const SUMMARY_MAX_CHARS = 200;

/** Section 6b: "When in doubt, choose minor." */
const FALLBACK = { type: 'minor', summary: 'A teaching session with your sapling.' };

const INSTRUCTION = `Analyze this learning journal conversation transcript. Classify the
session and summarize it. Respond with ONLY this JSON, no other text:
{"type": "major" | "minor", "summary": "<one warm sentence, max 20 words, describing what the learner worked on or learned>"}

"major" = a breakthrough: a new concept clearly understood, a milestone
completed, a significant aha-moment, or overcoming a hard blocker.
"minor" = incremental practice, a small insight, a good attempt, or a
productive failure. When in doubt, choose "minor".`;

export default async function handler(req, res) {
  try {
    const body = guardRequest(req);
    enforceRateLimit(req, RATE_LIMIT);
    const transcript = sanitizeTurns(body.transcript);

    // Nothing was taught, so there is nothing to classify. Still a valid
    // answer rather than an error — the caller should never have to branch.
    if (transcript.length === 0) {
      res.status(200).json(FALLBACK);
      return;
    }

    const { text } = await callClaude({
      model: MODEL,
      system: INSTRUCTION,
      messages: [{ role: 'user', content: render(transcript) }],
      maxTokens: MAX_TOKENS,
      thinking: THINKING,
      effort: EFFORT,
    });

    res.status(200).json(parseClassification(text));
  } catch (err) {
    // Two different situations, deliberately answered differently.
    //
    // If we *declined* the work — wrong method, oversized body, rate limited —
    // say so. Returning a classification we never performed would be a lie in
    // our own API, and the caller already treats a non-ok response by saving as
    // `minor`, so the session survives either way.
    if (DECLINED.has(err?.status)) {
      sendError(res, err);
      return;
    }

    // If the work *failed* — API unreachable, upstream 500, unparseable output —
    // answer `minor` with a 200. A classifier outage must not cost someone the
    // session they just finished teaching. The real cause goes to the log.
    console.error('[classify] falling back to minor:', err?.message ?? err);
    res.status(200).json(FALLBACK);
  }
}

function render(transcript) {
  const lines = transcript.map((m) => `${m.role === 'user' ? 'Learner' : 'Sapling'}: ${m.content}`);
  return `<transcript>\n${lines.join('\n\n')}\n</transcript>`;
}

/**
 * Parse defensively, per Section 6b.
 *
 * Three things go wrong in practice and all three are handled here: the model
 * wraps the JSON in a markdown fence, it adds a sentence before or after the
 * object, or it returns valid JSON with the wrong field types. Anything this
 * function cannot make sense of becomes a `minor`.
 */
export function parseClassification(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return FALLBACK;

  // Strip a ```json ... ``` fence if there is one, then fall back to the first
  // {...} span, which survives a stray sentence on either side.
  let candidate = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  if (!candidate.startsWith('{')) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start === -1 || end <= start) return FALLBACK;
    candidate = candidate.slice(start, end + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return FALLBACK;
  }

  if (!parsed || typeof parsed !== 'object') return FALLBACK;

  // Anything that is not exactly "major" becomes "minor" — including "Major",
  // "breakthrough", and undefined. The spec's tiebreak is the safe default.
  const type = parsed.type === 'major' ? 'major' : 'minor';

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
      ? parsed.summary.trim().slice(0, SUMMARY_MAX_CHARS)
      : FALLBACK.summary;

  return { type, summary };
}
