import DebugPanel from './DebugPanel.jsx';
import TreeSVG from './TreeSVG.jsx';
import { growthStage } from '../lib/treeLayout.js';

/**
 * Screen 2 — one tree, full size.
 *
 * Deliberately thin for now — session history arrives in Phase 5. The
 * "Talk to your sapling" button was the seam Phase 3 attached to: it shipped
 * disabled in Phase 2 so the shape of the screen was already right, and turning
 * it on cost exactly one onClick.
 */
export default function TreeView({
  tree,
  sessions,
  newSessionId,
  onBack,
  onTalk,
  onGrew,
  onCleared,
}) {
  const count = sessions.length;

  // pb-28 rather than pb-36: 144px of bottom padding was most of the reason this
  // screen scrolled, and 112px still clears the 96px floor graphic.
  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-6 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="rounded-pill px-1 text-sm text-bark underline transition duration-200 hover:text-ink"
      >
        ← Back to the room
      </button>

      <header className="mt-4">
        <h1 className="text-3xl font-bold text-ink sm:text-4xl">{tree.skill_name}</h1>
        <p className="mt-1 text-bark">
          {/* The label comes from the layout module, which owns the thresholds, so
              the words and the drawing can never disagree about how grown this
              tree is. */}
          {growthStage(count).label} ·{' '}
          {count === 0 ? 'not taught yet' : `${count} ${count === 1 ? 'session' : 'sessions'}`}
        </p>
      </header>

      {/* The card is a picture frame, so its size is fixed and the tree changes
          inside it. aspect-[6/7] is exactly the 312x364 canvas frame's ratio, so
          the drawing fits edge to edge with no letterboxing; height drives width,
          which is what stops the card resizing as the tree grows.

          Capped in px as well as vh: without the cap the same tree would be a
          different size on every monitor. */}
      <div className="mt-6 flex justify-center">
        <div className="aspect-[6/7] h-[36vh] max-h-[340px] min-h-[200px] rounded-cozy bg-parchment shadow-soft">
          <TreeSVG
            planted
            idle
            sessions={sessions}
            newSessionId={newSessionId}
            frameMode="canvas"
            className="h-full w-full"
          />
        </div>
      </div>

      <div className="mt-6 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={onTalk}
          className="rounded-cozy bg-sage px-6 py-3 font-semibold text-cream shadow-soft transition duration-200 ease-out hover:bg-sage/90 active:translate-y-px"
        >
          Talk to your sapling
        </button>
        <p className="text-xs text-bark">
          {count === 0 ? 'Teach it the first thing you learned.' : 'Teach it something new.'}
        </p>
      </div>

      {/* Vite substitutes a literal `false` here in a production build, so both
          the branch and the imported module are dropped from the bundle. */}
      {import.meta.env.DEV && <DebugPanel treeId={tree.id} onGrew={onGrew} onCleared={onCleared} />}
    </div>
  );
}
