import { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble.jsx';
import { addSession } from '../lib/storage.js';

/**
 * Screen 3 — the teach-back.
 *
 * Two rules govern this screen, and both are about not losing anyone's words:
 *
 *   1. Nothing is saved unless "End session" completes. No autosave, no draft,
 *      no beforeunload handler. Closing the tab discards the conversation,
 *      which is what makes a saved session mean "I finished teaching."
 *   2. A failed send keeps the message on screen with a Retry, rather than
 *      dropping it and clearing the box. The one thing worse than an error is
 *      an error that eats what you typed.
 */
const FAREWELL = 'Thank you for sharing what you learned with me 🌱';
const FAREWELL_HOLD_MS = 1400;

export default function ChatScreen({ tree, recentSummaries, onGrew, onCancel }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState(null);
  // 'chatting' -> 'ending' (classifying, behind the farewell) -> 'done'
  const [phase, setPhase] = useState('chatting');

  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const greeted = useRef(false);

  const taughtSomething = messages.some((m) => m.role === 'user');
  const busy = waiting || phase !== 'chatting';

  // The sapling speaks first. Guarded with a ref because React 18's StrictMode
  // runs effects twice in development, and without it the sapling greets twice.
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    void exchange([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Follow the conversation down as it grows.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, waiting]);

  /**
   * One round trip. `history` is what the sapling should reply to — the caller
   * decides whether the new message is already in it, which is what makes
   * Retry work without duplicating the user's turn.
   */
  async function exchange(history) {
    setWaiting(true);
    setError(null);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          skillName: tree.skill_name,
          recentSummaries,
          messages: history,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Your sapling did not answer.');

      setMessages([...history, { role: 'assistant', content: data.reply }]);
    } catch (err) {
      // The user's turn stays in `history`, so re-rendering from it keeps their
      // words on screen. Only the reply is missing.
      setMessages(history);
      setError(err.message);
    } finally {
      setWaiting(false);
      inputRef.current?.focus();
    }
  }

  function send() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft('');
    void exchange([...messages, { role: 'user', content: text }]);
  }

  /**
   * End the session: classify, say goodbye, save, hand the new session up.
   *
   * The order matters. The farewell shows immediately and the classify call
   * runs behind it, so its latency is invisible. And the save is downstream of
   * the classify but not conditional on it — `/api/classify` answers with a
   * `minor` even when it fails, so there is no path where a finished
   * conversation is thrown away because the classifier misbehaved.
   */
  async function endSession() {
    if (busy) return;

    // Nothing was taught, so there is nothing to grow. Leave silently rather
    // than saving an empty session that would put a leaf on the tree.
    if (!taughtSomething) {
      onCancel();
      return;
    }

    setPhase('ending');
    setError(null);

    // The transcript is what was said, not what is on screen — the farewell is
    // interface, the same words every time, and is not part of the teaching.
    const transcript = messages;
    setMessages([...messages, { role: 'assistant', content: FAREWELL }]);

    let classification = { type: 'minor', summary: '' };
    try {
      const response = await fetch('/api/classify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ transcript }),
      });
      if (response.ok) classification = await response.json();
    } catch (err) {
      // Already the fallback. Logged, not surfaced: the session still saves,
      // so there is nothing here the user can act on.
      console.error('[chat] classify failed, saving as minor', err);
    }

    try {
      const session = await addSession({
        treeId: tree.id,
        transcript,
        classification: classification.type,
        summary: classification.summary,
      });

      await hold(FAREWELL_HOLD_MS);
      setPhase('done');
      onGrew(session);
    } catch (err) {
      // Storage failed — quota, private browsing. This one the user can act on,
      // so it goes back to the screen with the conversation still intact.
      setPhase('chatting');
      setMessages(transcript);
      setError(err.message);
    }
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-2xl flex-col px-5 pt-6 pb-6">
      <header className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-bold text-ink">{tree.skill_name}</h1>
          <p className="text-xs text-bark">Teach your sapling what you learned</p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="shrink-0 text-sm text-bark underline transition duration-200 hover:text-ink disabled:opacity-45"
        >
          Leave
        </button>
      </header>

      <div
        ref={scrollRef}
        className="mt-4 flex-1 space-y-3 overflow-y-auto rounded-cozy bg-cream-deep/40 p-4"
      >
        {messages.map((message, i) => (
          <MessageBubble
            key={i}
            role={message.role}
            // The last turn is the user's own when a send failed — dim it so it
            // reads as "not delivered" rather than as part of the conversation.
            failed={Boolean(error) && message.role === 'user' && i === messages.length - 1}
          >
            {message.content}
          </MessageBubble>
        ))}

        {waiting && <MessageBubble role="assistant" pending />}
      </div>

      {error && (
        <div className="rise mt-3 flex flex-wrap items-center gap-3 rounded-cozy bg-amber/25 px-4 py-3">
          <p className="flex-1 text-sm text-ink">{error}</p>
          <button
            type="button"
            onClick={() => exchange(messages)}
            className="rounded-pill bg-bark px-4 py-1.5 text-sm font-semibold text-cream transition duration-200 hover:bg-bark/90"
          >
            Try again
          </button>
        </div>
      )}

      <div className="mt-3 flex items-end gap-2">
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          disabled={busy}
          placeholder="Today I figured out…"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter breaks the line. Teaching sometimes needs
            // a paragraph.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          className="max-h-40 min-h-[3.25rem] flex-1 resize-y rounded-cozy border border-leaf/60 bg-parchment px-4 py-3 text-ink transition duration-200 placeholder:text-bark/60 focus:border-sage focus:outline-none disabled:opacity-60"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || draft.trim().length === 0}
          className="rounded-cozy bg-sage px-5 py-3 font-semibold text-cream shadow-soft transition duration-200 hover:bg-sage/90 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
        >
          Send
        </button>
      </div>

      <div className="mt-3 flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={endSession}
          disabled={busy}
          className="rounded-cozy border border-bark/40 px-5 py-2 text-sm font-semibold text-bark transition duration-200 hover:bg-parchment disabled:opacity-45"
        >
          {phase === 'chatting' ? 'End session' : 'Growing…'}
        </button>
        <p className="text-xs text-bark">
          {taughtSomething
            ? 'Ending saves this session and grows your tree.'
            : 'Nothing is saved until you end the session.'}
        </p>
      </div>
    </div>
  );
}

function hold(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
