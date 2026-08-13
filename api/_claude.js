/**
 * api/_claude.js — the one place that talks to the Anthropic API.
 *
 * The leading underscore matters: Vercel turns every file under /api into an
 * HTTP route, and this one is a helper, not an endpoint. The underscore keeps
 * it off the network.
 *
 * The two endpoints use different models, so this file takes the model and its
 * tuning as arguments and holds no opinion about either. That is not tidiness —
 * the two models disagree about what a valid request looks like:
 *
 *   - Sonnet 5 has thinking ON by default, so it must be switched off
 *     explicitly, and it accepts `output_config.effort`.
 *   - Haiku 4.5 has thinking off when the field is simply omitted, and it
 *     **rejects `output_config.effort` with a 400** — effort is not supported
 *     on that model.
 *
 * Sending one model's tuning to the other is a runtime failure, not a build
 * one, which is why `thinking` and `effort` are omitted from the body entirely
 * unless a caller asks for them.
 *
 * Two things hold for both models and are handled here rather than per caller:
 *
 *   - The response `content` is an array of typed blocks and may contain
 *     thinking blocks, so `content[0].text` is a bug waiting to happen. See
 *     textFrom() below.
 *   - No `temperature` / `top_p` / `top_k` anywhere, deliberately. Sonnet 5
 *     rejects non-default sampling parameters with a 400. Steer with the prompt.
 */

const ENDPOINT = 'https://api.anthropic.com/v1/messages';

/** An error whose message is already written for a person to read. */
export class FriendlyError extends Error {
  constructor(status, message, cause) {
    super(message, { cause });
    this.name = 'FriendlyError';
    this.status = status;
  }
}

/**
 * Call a model once and return its visible text.
 *
 * @param {object}  input
 * @param {string}  input.model     the model id — each endpoint owns its own
 * @param {string}  input.system    system prompt
 * @param {Array<{role, content}>} input.messages
 * @param {number}  input.maxTokens caps thinking and visible text *together*
 * @param {object=} input.thinking  omitted from the body unless supplied
 * @param {string=} input.effort    omitted from the body unless supplied
 * @returns {Promise<{text: string, stopReason: string}>}
 */
export async function callClaude({ model, system, messages, maxTokens, thinking, effort }) {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  // Only reachable on a misconfigured deployment, but the alternative is a
  // 401 from Anthropic that reads like the user's fault.
  if (!apiKey) {
    throw new FriendlyError(500, 'This sapling cannot hear you — the server is missing its key.');
  }

  // Built conditionally: a key that is present but undefined still serialises,
  // and `output_config: undefined` is not the same as no output_config.
  const body = { model, max_tokens: maxTokens, system, messages };
  if (thinking) body.thinking = thinking;
  if (effort) body.output_config = { effort };

  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    // DNS, TLS, socket — anything before an HTTP status exists.
    throw new FriendlyError(
      502,
      'Could not reach your sapling. Check your connection and try again.',
      err,
    );
  }

  if (!response.ok) {
    // The upstream body can contain request details, so it goes to the server
    // log; the caller gets the sentence above it.
    console.error('[claude] %d %s', response.status, await readErrorBody(response));
    throw new FriendlyError(statusToSend(response.status), messageForStatus(response.status));
  }

  const message = await response.json();

  // Safety classifiers can decline a request outright. Unlikely for a learning
  // diary, but "I'm learning penetration testing" is a real thing someone
  // might teach a sapling, and an unhandled refusal renders as an empty bubble.
  if (message.stop_reason === 'refusal') {
    throw new FriendlyError(
      422,
      'Your sapling did not feel able to answer that one. Try telling it something else you learned.',
    );
  }

  return { text: textFrom(message), stopReason: message.stop_reason };
}

/**
 * Pull the visible reply out of a response.
 *
 * `content` is an array of typed blocks, not a string. With thinking enabled
 * the first block may be a thinking block, so indexing `content[0]` returns
 * undefined text and the sapling appears to say nothing. Filtering by type and
 * joining is correct whether or not thinking is on, which is why it stays even
 * though this file currently disables thinking — re-enabling it is one line,
 * and that line should not be able to break the reply.
 */
export function textFrom(message) {
  const blocks = Array.isArray(message?.content) ? message.content : [];
  return blocks
    .filter((block) => block?.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim();
}

async function readErrorBody(response) {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return '(no body)';
  }
}

/** Pass rate limiting through as itself; collapse everything else to 502. */
function statusToSend(status) {
  return status === 429 ? 429 : 502;
}

function messageForStatus(status) {
  if (status === 401 || status === 403)
    return 'This sapling cannot hear you — the server key was refused.';
  if (status === 429) return 'Your sapling needs a moment to catch up. Try again shortly.';
  if (status === 400) return 'Your sapling could not make sense of that. Try again.';
  return 'Your sapling is dozing off. Try again in a moment.';
}
