/**
 * One line of the conversation.
 *
 * The sapling sits left in parchment, the person sits right in sage. Nothing
 * here knows about the API — it renders a role and a string.
 *
 * @param role     'assistant' (the sapling) or 'user'
 * @param children the message text
 * @param pending  true while the sapling is composing — renders the dots
 * @param failed   true if this message never reached the sapling
 */
export default function MessageBubble({ role, children, pending = false, failed = false }) {
  const isSapling = role === 'assistant';

  return (
    <div className={`rise flex ${isSapling ? 'justify-start' : 'justify-end'}`}>
      <div
        className={[
          'max-w-[85%] rounded-cozy px-4 py-2.5 shadow-soft sm:max-w-[75%]',
          isSapling ? 'bg-parchment text-ink' : 'bg-sage text-cream',
          // A failed message stays on screen rather than vanishing, so the
          // words are never lost — it just stops looking delivered.
          failed ? 'opacity-60' : '',
        ].join(' ')}
      >
        {pending ? (
          <span className="typing" aria-label="Your sapling is thinking">
            <span />
            <span />
            <span />
          </span>
        ) : (
          <p className="text-[0.95rem] leading-relaxed whitespace-pre-wrap">{children}</p>
        )}
      </div>
    </div>
  );
}
