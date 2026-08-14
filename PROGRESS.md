# Progress log

A session-by-session record of what was built, what was decided, and what it
cost. Newest entry first. Written by `/log` at the end of each session.

This is not the README. The README explains what SkillTree is and how to run it.
This file is for me — so I can pick up where I left off, and so I can explain
every decision in this repo without re-reading the code.

---

## 2026-08-13 · Phase 7 · rate limiting, README, env checklist

**Phase:** Phase 7 — Ship, trimmed to three items by me · **complete**
**Branch:** `phase-3-chat`. Still uncommitted (no git run this session).
**Prompt I gave:** "I have interviews this week, so scope tightly and add nothing
I didn't ask for. Trimmed Phase 7 — three things only: (1) rate limiting on
`api/chat.js` and `api/classify.js`, per-IP, simple in-memory counter, no new
dependency, friendly warm-amber error when exceeded, comment the limitation of
in-memory limiting on serverless. (2) `README.md`: what SkillTree is, how to run
it locally noting `vercel dev` is required for `/api`, a mermaid architecture
diagram, and a Design decisions section covering sessions as the single source of
truth, deterministic seeding, the storage module that absorbed Phase 3 with zero
edits, and the model split — state each decision's cost. (3) A production env-var
checklist for Vercel, and `vercel.json` if needed. Do NOT build Supabase, demo
mode, or a polish pass." Then: lower the limits to 10/min chat and 5/min
classify, and add a screenshot at `docs/screenshot.png`.

### Changed

- `api/_rateLimit.js` — new, untracked. Per-IP `Map`, fixed window, sweeps
  expired entries above 5000 keys, throws the existing `FriendlyError(429, …)`
- `api/chat.js` — `RATE_LIMIT` 10/min, enforced after `guardRequest`
- `api/classify.js` — `RATE_LIMIT` 5/min; new `DECLINED` set (405, 413, 429) that
  passes through as itself instead of becoming a fake `minor`
- `README.md` — rewritten: screenshot, mermaid diagram, four design decisions
  with costs, Vercel env-var table, why there is no `vercel.json`
- `docs/.gitkeep` — new. Holds the screenshot the author will drop in
- `CLAUDE.md` — Phase 3 negative cases recorded; Phase 4 skipped by choice;
  Phase 7 trimmed and complete

### Decisions

- **Limits set low on purpose** — 10/min chat, 5/min classify. A person writing a
  real explanation cannot reach ten messages a minute, so the tighter number
  costs nothing in practice and the looser one bought nothing once multiplied by
  the instance count. Cost: the author will trip it while testing rapidly, which
  is the failure we chose.
- **In-memory counters, no dependency.** Costs: each serverless instance keeps
  its own `Map`, so N warm instances allow roughly N times the limit and a cold
  start resets the count. It stops an accidental loop; it does not stop anyone
  deliberate. Real enforcement needs Upstash or Vercel KV — a dependency and a
  service this project does not have. Documented in `_rateLimit.js` and README.
- **429 on classify travels back as a 429**, not as a fabricated `minor`.
  Returning a classification we deliberately declined to perform would be a lie
  in our own API, and `ChatScreen` already saves as `minor` on any non-ok
  response, so the session survives either way. Cost: the rate-limit sentence
  never reaches the user on that path, because the caller ignores the body.
- **No `vercel.json`.** The Vite preset already detects `vite build` → `dist/`
  and serves `api/*.js` as Node functions, and `"type": "module"` makes the ESM
  handler signature correct. Cost: the absence is invisible — someone will wonder
  whether it was forgotten, which is why the README says it was not.
- **No UI change for the 429.** `ChatScreen` already renders API errors in
  `bg-amber/25` with a Try again button, so the warm-amber requirement was
  already met by the existing path. Cost: none I can find — a second error
  surface would have been strictly worse.

### Verified

- lint: clean (`eslint .`, exit 0) · build: succeeds (166.48 kB / 54.24 kB gzip)
- `npm run check:classify`: 14/14 · `npm run check:tree`: 6/6
- **not verified: the rate limiter firing.** No request was made against it this
  session — `vercel dev` was not run, and neither limit has been observed
  rejecting anything. The logic is unexercised.
- commits: **none.** No git commands run this session, by instruction.

### Not done / next

- Drop the screenshot into `docs/screenshot.png` — the README links it already,
  so until then the image renders broken on GitHub.
- Trip the limiter once under `vercel dev` (send 11 messages inside a minute) to
  confirm the 429 renders in warm amber with a working Try again.
- Commit Phase 3 + Phase 7 together and merge `phase-3-chat`.
- `.gitattributes` (`* text=auto eol=lf`) still open from the Phase 7 backlog.

### Ask Claude about

- The `git status` discrepancy from the last entry is still unresolved: several
  Phase 2 files show as modified against a commit that should contain them. Read
  the diff before committing.
- The limiter keys on the first `x-forwarded-for` entry, which a client can send
  freely when a request does not pass through Vercel's proxy. On Vercel the proxy
  overwrites it, so this is fine in production and spoofable under `vercel dev` —
  worth knowing before quoting the limit as a security control in an interview.

---

## 2026-08-13 · Phase 3 · teach-back chat, verified in browser

**Phase:** Phase 3 — The conversation (`ChatScreen` + `MessageBubble` + the two
serverless functions) · **complete**
**Branch:** `phase-3-chat`. All of Phase 3 is still **uncommitted** — `api/`,
`ChatScreen.jsx`, `MessageBubble.jsx`, and `check-classify.mjs` are untracked.
**Prompt I gave:** "Implement Phase 3 — the teach-back conversation. Build
`ChatScreen` and `MessageBubble` plus the two Vercel serverless functions per
Section 6's contracts. Three facts about the current model, verified against
Anthropic's docs — do not work from memory: model ID is `claude-sonnet-5`;
thinking is on by default so the content array can contain thinking blocks,
never read `content[0]`; non-default sampling parameters are rejected, do not
send temperature. Key read only from `process.env.ANTHROPIC_API_KEY`. Cap
history at 30 turns, reject oversized bodies, parse the classifier defensively,
keep the user's message on screen with a retry if a request fails, and save
nothing unless End session is clicked." Then, across three follow-ups: split the
models (Haiku for chat, Sonnet for classify), replace the session shape with
three phases plus affirmation and refinement rules, and resolve the Phase 3
conflict rather than threading it.

### Changed

- `api/` (untracked) — `_claude.js` one call to the Anthropic API, model and
  tuning per caller; `_http.js` POST-only + 100 KB body cap + 30-turn cap;
  `chat.js` → `{ reply }`; `classify.js` → `{ type, summary }`
- `src/components/ChatScreen.jsx`, `MessageBubble.jsx` (untracked) — screen 3
- `src/App.jsx` (+35) — third screen, `recentSummaries`, `handleGrew` lands on the tree
- `src/components/TreeView.jsx` (26 changed) — "Talk to your sapling" enabled
- `src/styles/index.css` (+38) — typing dots
- `eslint.config.js` (+10) — Node scope for `api/**`, the only place `process` is legal
- `scripts/check-classify.mjs` (untracked) + `package.json` — 14 parser cases
- `README.md` (+60), `CLAUDE.md` (+40) — `vercel dev` documented in both

### Decisions

- **Two models, split by where latency lands.** `claude-haiku-4-5-20251001` for
  chat (latency is felt in conversation; a 1–3 sentence reply does not need a
  frontier model) and `claude-sonnet-5` for classify (runs behind the 1.4s
  farewell, so its latency is invisible, and major-vs-minor is a real judgment
  that shapes the tree permanently). Costs: two models to keep track of, two
  sets of API rules, and conversation quality now rests on the cheaper one — if
  the sapling feels dim, this is the first thing to reconsider, not the prompt.
- **The tuning moved out of `_claude.js` because the two models disagree about
  valid requests.** Haiku 4.5 **rejects `output_config.effort` with a 400** and
  is pre-adaptive (thinking is off when the field is omitted); Sonnet 5 has
  thinking on by default and accepts effort. The shared caller now omits both
  fields unless a caller passes them. Sending one model's tuning to the other
  would have 400'd on the first message.
- **Thinking off on both calls.** `max_tokens` caps thinking and visible text
  *together*, so a 512-token budget could be spent entirely on reasoning and
  return an empty bubble. Cost: shallower replies than the models can give; the
  `type === 'text'` block filter stays regardless, so turning it back on is one
  line and cannot break the reply.
- **Raw `fetch`, not `@anthropic-ai/sdk`.** Two calls do not justify a
  dependency. Costs: hand-rolled error mapping, no types, and I own the request
  shape if the API changes.
- **`/api/classify` answers 200 even when it fails**, with `minor`, so the caller
  has no failure branch and a finished session can never be lost. Costs: a real
  outage is invisible from the client and every session quietly becomes a leaf —
  the only signal is the server log.
- **Structured outputs (`output_config.format`) considered and rejected.** Sonnet
  5 supports schema-constrained JSON, which would make a malformed
  classification impossible. Rejected because the fallback path has to exist
  anyway for 500s, timeouts and refusals, so a schema would delete the
  fence-stripping but not the error handling — and Section 6b specifies
  defensive parsing. Cost: ~40 lines of parser a schema would have made
  unnecessary, now covered by `npm run check:classify`.
- **A synthetic opening turn.** The Messages API requires `messages[0]` to be a
  user turn but the sapling speaks first, so the server injects
  `(Your owner has just walked up to your pot.)`. Never displayed, never stored.
  Cost: invisible scaffolding that needs explaining to a reviewer.
- **Nothing saved without "End session"** — no autosave, no `beforeunload`; an
  empty session saves nothing and leaves silently. The stored transcript also
  excludes the farewell, which is interface rather than teaching. Costs: a
  browser crash mid-conversation loses everything, by design; and a replayed
  session will not look identical to what was on screen.
- **The prompt runs a three-phase session** (document → recall → stretch), with
  gap-*noticing* separated from gap-*raising*: a wrong statement gets a gentle
  probe now, a missing piece is held to the end and framed as the sapling's
  curiosity, one per session. Costs: the model infers its own phase from the
  transcript every turn with no state to help it, and "skip Phase 3 if they were
  hesitant at any point" asks it to remember hesitancy across a whole
  conversation. Expect drift in long sessions — deliberately not fixed yet.
- **Phase 3 asks the learner to find their own edge**, rather than the sapling
  reaching into adjacent territory. The earlier draft pulled directly against
  "never add facts they didn't teach you" and left the model refereeing that
  line every stretch turn; sourcing the stretch from their own material removes
  the conflict instead of managing it. Cost: a comfortable but unimaginative
  learner now gets no stretch at all, because the sapling cannot supply one.
- **Two empty-handed cases kept separate.** Nothing prepared → ask something
  small (what confused you, what did you try, what did you read). Blanked on
  something just asked → reassure only. Cost: a near-duplicate pair of rules the
  model has to tell apart; merging them, which I did once, deletes the probe that
  keeps a "nothing to report" visit from dying in silence.

### Verified

- lint: clean (`eslint .`, exit 0) · build: succeeds (166.48 kB / 54.24 kB gzip)
- `npm run check:classify`: 14/14 — fences, chatty preambles, truncated JSON,
  wrong field types, arrays, `null`, `undefined`. Every path returns a value that
  will satisfy the `check (classification in ('major','minor'))` constraint
  Phase 4 adds
- `npm run check:tree`: 6/6, unchanged
- `ANTHROPIC_API_KEY`, `api.anthropic.com`, `x-api-key`, and both model ids
  appear **zero** times in `src/` and zero times in `dist/`
- **ran the app (by me, not the assistant): `vercel dev`, held a real
  conversation with a sapling, ended the session, watched a branch grow, and
  confirmed it persisted across a refresh.** Both negative cases confirmed too:
  abandoning mid-conversation saves nothing, and ending a session with no
  messages saves nothing. This is what moves Phase 3 from built to complete;
  everything above it is command output.
- commits: **none.** Phase 3 is entirely uncommitted on `phase-3-chat`.

### Not done / next

- Commit and push Phase 3, then merge `phase-3-chat` to `main`.
- Watch for phase drift in a longer session before adding any client-side phase
  tracking. Deliberately deferred.
- Rate limiting on both routes is Phase 7, per Section 8.
- Phase 4 (Supabase + auth) is next. `storage.js` signatures are unchanged by
  this phase, which is the swap staying cheap as designed.

### Ask Claude about

- **`git status` lists files this phase has no reason to touch** — `storage.js`,
  `treeLayout.js`, `seededRandom.js`, `PotShelf.jsx`, `TreeSVG.jsx`,
  `DebugPanel.jsx`, `.gitignore` — and `git diff --stat` does not show them.
  Phase 2 files modified relative to a commit that supposedly contains them.
  Read the diff before committing rather than trusting my file list.
- **Dating.** This entry is headed with today's date, but the two commits made
  earlier are dated 2026-07-29, which implies a two-week gap that did not
  happen. One of the two clocks is wrong; worth a look before it propagates.
- **The prompt is now long** and runs on the cheaper model. If the sapling drifts
  between phases or starts quizzing during documentation, suspect prompt length
  on Haiku before suspecting the phase rules.
- Both `_claude.js` and `_http.js` rely on the leading underscore to stay off the
  network. That is a Vercel convention, not something the code enforces — worth
  confirming on the first real deploy that neither is reachable.

---

## 2026-07-29 · Phase 2 follow-up · TreeView resize fix

**Phase:** Phase 2 — layout correction to the tree view · **complete, merged to
main**
**Branch:** `phase-2-tree-view`, fast-forwarded into `main`. Commit `d6102ec`
(6 files, +162 / −19), on `origin/main`.
**Prompt I gave:** "The TreeView card is too large. On a 1440x900 screen the tree
fills the viewport and I have to scroll to reach 'Talk to your sapling'. Three
fixes: size the tree so the whole view fits one 900px viewport using
viewport-relative height; give the card a fixed aspect ratio so it stops resizing
as the tree grows; set `preserveAspectRatio="xMidYMax meet"` so the pot stays
planted at the bottom. Keep the shelf miniatures working."

### Changed

- `src/lib/treeLayout.js` — `layoutTree(sessions, { frame })` gains a `'canvas'`
  mode; exports `CANVAS_FRAME`
- `src/components/TreeSVG.jsx` — new `frameMode` and `preserveAspectRatio` props,
  the latter defaulting to `xMidYMax meet`
- `src/components/TreeView.jsx` — card is a fixed-aspect frame; `pb-36` → `pb-28`
- `src/components/PotShelf.jsx` — fixed SVG box instead of `w-auto`
- `scripts/check-determinism.mjs` — a canvas-mode check group
- `PROGRESS.md` — the follow-up notes now superseded by this entry

### Decisions

- **Uniform framing for TreeView, shrink-wrapped for the shelf.** In `'canvas'`
  mode every stage shares the mature frame, so one canvas unit is always the same
  number of pixels and growth reads as growth rather than each stage being
  rescaled to fill the card. **This reverses Phase 1's pot-crop decision, for
  TreeView only.** Costs: a sprout now sits in a card roughly 57% empty above it —
  headroom by design, but the opposite of the complaint that started this. The
  shelf keeps per-stage frames, where a tall empty box was the original bug.
- **The card is a fixed-aspect frame.** `aspect-[6/7]` is exactly the 312×364
  canvas frame, so nothing letterboxes, and height drives width so the frame
  cannot move as the tree grows. Cost: at 324×278 the tree is modest on a large
  monitor; fitting six stacked elements into 900px is what bounds it.
- **A px cap on top of the vh height** (`h-[36vh] max-h-[340px]`). Cost: unused
  space on very tall screens. Benefit: the same tree is the same size on every
  desktop, which pure `36vh` would not give.

### Verified

- lint: clean · build: succeeds (161.25 kB / 52.76 kB gzip)
- `npm run check:tree`: 6 groups pass, including the new canvas-mode group —
  bounds, trunk-centred, frame aspect matches the card, and one frame at every
  stage (`4 96 312 364`)
- `dist` grepped again for `Add fake major session` and `dev build only`:
  0 matches, so the debug panel is still tree-shaken
- **visually confirmed by me, outside the assistant's session**, via
  `npm run dev`: the fix holds in the browser and the view no longer scrolls.
  This bug was found by looking at it in the first place — as was the sprout
  framing — which is why the whole card-sizing problem existed to fix.
- the per-element px table below is still arithmetic from Tailwind's type scale,
  not a measurement. The outcome is confirmed; the individual rows are not.

| element | px | cumulative |
| --- | --- | --- |
| `pt-6` | 24 | 24 |
| back link (`text-sm`, 20px line) | 20 | 44 |
| skill name + stage label | 85.6 | 129.6 |
| card (`mt-6` + 324) | 348 | 477.6 |
| button + helper (`mt-6`) | 97.6 | **575.2** |
| debug panel (dev only) | 162 | 737.2 |
| `pb-28` | 112 | 849.2 |

### Not done / next

- The sprout's empty card was looked at and accepted — it reads as headroom, not
  as barren. If that judgement ever changes, the canvas frame's top edge moves
  down from `y=96` and the mature stage needs a second frame.
- No `.gitattributes`: these files are LF in the repo and CRLF on checkout here,
  so on another machine every one shows as modified with no real change.

---

## 2026-07-29 · Phase 2 · tree rendering engine

**Phase:** Phase 2 — `treeLayout.js`, `TreeSVG`, `TreeView` · **complete, merged
to main**
**Branch:** `phase-2-tree-view`, fast-forwarded into `main`. Commit `2ed2489`
(12 files, +1377 / −63), on `origin/main`. *Corrected 2026-07-29: this entry
originally said "not yet committed" with an unverified branch, because git was
off-limits during the build session.*
**Prompt I gave:** "Implement Phase 2 — the tree rendering engine: `treeLayout.js`
as a pure deterministic seeded function per Section 4's derivation rule, EXTEND
`TreeSVG.jsx` (handle the POT_FRAME viewBox crop explicitly), quadratic Béziers
for branches, palette greens, ~1.2s growth animation, a minimal `TreeView.jsx`
wired to `handleOpenTree`, and a dev-only debug panel behind `import.meta.env.DEV`
writing through `storage.addSession`."

### Changed

- `src/lib/seededRandom.js` — new. xmur3 + mulberry32, one generator per session id
- `src/lib/treeLayout.js` — new. `layoutTree(sessions)` → trunk, branches, leaves,
  viewBox; also exports `growthStage(count)` so UI text can't drift from the drawing
- `src/components/TreeSVG.jsx` — extended. Pot and sprout untouched; added trunk,
  branch, leaf rendering and a layout-driven viewBox
- `src/components/TreeView.jsx` — new. Screen 2, minimal
- `src/components/DebugPanel.jsx` — new. Dev-only, writes real sessions
- `src/components/PotShelf.jsx` — one line: shelf pots now draw real miniatures
- `src/App.jsx` — two screens, `handleOpenTree` opens TreeView, `handleGrew` /
  `handleCleared` refresh state
- `src/lib/storage.js` — added `clearSessions(treeId)`
- `src/styles/index.css` — `.leaf-unfurl`, `@keyframes branch-draw`, `.branch-draw`
- `scripts/check-determinism.mjs` — new. 5 check groups, no test dependency
- `package.json` — added `check:tree` script

### Decisions

- **Branch heights are stable, not redistributed.**
  `attachT(i) = 0.30 + 0.60(1 − e^(−0.28i))` — monotonic, asymptotic to 0.90, and
  branch 2 sits at the same fraction whether the tree has 3 branches or 30. Costs:
  spacing compresses, so past ~8 majors the upper branches crowd; and the
  asymptote means the trunk's top 10% never carries a branch.
- **viewBox = a per-stage table, expanded if content escapes it.** Fitting the
  frame to content would rescale the tree after every single leaf. Costs: the tree
  snaps smaller at 1, 5, and 15 sessions, and `viewBox` is an attribute so that
  snap can't be CSS-transitioned. Measured headroom is 15–26 units, so the
  expansion guard never fired in 1,600 layouts — it is untested insurance.
- **Least-loaded overflow, not a rotating counter.** A counter can put a 6th leaf
  on a full branch while another holds one, because it can't see the state it's
  balancing. Costs: a newly appended branch absorbs a burst of overflow leaves
  until it catches up; and it is not literally "round-robin" as the spec words it,
  though it reduces to round-robin when branches are evenly loaded.
- **One generator per session id, not one stream per tree.** A shared stream would
  make each element's shape depend on how many came before it. Costs: draw order
  inside each element's code is now load-bearing — reordering two `rnd` calls
  silently reshapes every existing tree.
- **`pathLength="1"` for the branch draw animation.** No arc-length sampling, no
  `getTotalLength()`. Genuinely no downside I can find beyond needing to know the
  attribute exists.
- **No apical tip cluster.** Considered adding 2 decorative leaves at the trunk tip
  so a 1-session tree isn't a bare stick; rejected, because every mark tracing to
  a session is the architectural claim. Cost: a sapling with one major looks stark.
- **Debug panel writes through `storage.addSession`** with real classifications,
  so it exercises Phase 3's write-then-read path. Cost: fake rows are
  indistinguishable from taught ones in localStorage until you read the summaries.

### Verified

- lint: clean (`npm run lint`, exit 0)
- build: succeeds (`npm run build`, 160.98 kB / 52.65 kB gzip)
- `npm run check:tree`: all 5 groups pass — determinism across 14 session
  patterns, bounds, in-stage stability, a 1,600-layout jitter sweep, and the
  Section 4 counting rules
- production bundle grepped for `Add fake major session`, `Debug — dev build
  only`, `debug panel`, and `clear sessions from`: 0 matches, while
  `Talk to your sapling` is present — so the panel and `clearSessions` are both
  tree-shaken, and `TreeView` is not
- every changed module transforms through vite dev (HTTP 200 each)
- **visually verified by me, outside the assistant's session**, via
  `npm run dev`: all four growth stages render, the tree is identical after a
  refresh (Section 9's determinism criterion, confirmed by eye as well as by
  `check:tree`), and the shelf miniatures draw correctly. The assistant did not
  see any of this — no browser was connected to it — so everything above this
  bullet is command output and this bullet is mine.

The card sizing shipped here was wrong and was corrected the same day — the bug
was caught in that visual pass. See the TreeView resize entry above.

### Not done / next

- Phase 3 seam: `TreeView`'s disabled "Talk to your sapling" button, and
  `App.handleGrew(session)` — which is already exactly what end-of-chat will call.

### Ask Claude about

- The `frameFromStage` flag on the layout output is computed but nothing reads it.
  Keep it for the debug panel or drop it.
- Five Phase 1 quiz questions are still unanswered (see below).
- Six Phase 2 quiz questions were asked and are also unanswered.

---

## 2026-07-26 · Phase 1 · room, shelf, and planting shipped

**Phase:** Phase 1 — HomeScreen, PotShelf, sapling creation · **complete, merged
to main**
**Branch:** main. *Heading corrected 2026-07-29 from `2026-07-29` to `2026-07-26`:
both commits this entry cites, `a20b107` and `dae40fc`, are dated 2026-07-26, and
the old date broke the newest-first ordering.*
**Prompt I gave:** "Build HomeScreen, PotShelf, and the sapling-creation flow per
Sections 5 and 7: layered SVG cozy-room backdrop, an empty pot that when clicked
reveals a 'Grow a sapling' button, a naming input (1–50 chars), and a shelf
listing created trees. Store trees in localStorage for now behind a small storage
module with the same function signatures we'll later back with Supabase
(getTrees, createTree, getSessions, addSession). A new sapling renders as a
simple sprout in its pot."

### Changed

- `src/lib/storage.js` — localStorage behind four async functions
- `src/components/RoomBackdrop.jsx` — wall, window, floor as layered SVG
- `src/components/HomeScreen.jsx` — greeting, shelf, two-step planting flow
- `src/components/PotShelf.jsx` — grid of pots, one per skill
- `src/components/TreeSVG.jsx` — pot, plus a sprout when planted
- `src/App.jsx` — owns tree state, loads the room on mount
- `src/styles/index.css` — Tailwind v4 `@theme` tokens and animations
- `eslint.config.js`, `.prettierrc`, `.vscode/settings.json` — toolchain

### Decisions

- **localStorage now, Supabase later, behind one module.** Every function is
  `async` though localStorage is synchronous; rows use uuid ids, ISO timestamps,
  snake_case columns; validation lives in the storage layer, not just the UI.
  Costs: ceremony in code that does not need it yet, and a reviewer will ask me
  to justify the `async` — I need the answer ready.
- **Branches and leaves are never stored.** They are derived from classified
  sessions at render time. Costs: the tree's *appearance* is not versioned, so
  changing the layout algorithm later silently redraws every existing user's
  tree. Also no way to store a user-customised tree.
- **`getSessions` / `addSession` exist before anything writes a session.** The
  shelf needs the read path for counts. Costs: dead code until Phase 2.
- **Progressive disclosure on the planting flow** — the pot is the affordance, not
  a permanent form. Costs: one extra click, and the action is less discoverable.
- **Out of scope, not deferred:** streaks, points, badges, social, monthly
  summaries.

### Verified

- lint: clean (`eslint .`, exit 0)
- build: succeeds
- ran the app: planted a sapling, refreshed, it persisted; clicking a shelf pot
  shows the Phase 2 placeholder
- commits: `a20b107` feat: cozy room, pot shelf, and sapling planting flow ·
  `dae40fc` fix: room layout, SVG framing, and shelf card sizing

### Fixed this session

- Floor was `fixed`, pinning it to the viewport so content scrolled through it
  and a hard line cut across cards. Now `absolute`, anchored to the page.
- SVG `viewBox` showed the full 320×460 canvas (sized for a mature canopy), so a
  pot rendered small at the bottom of an empty box. Now framed to the pot.
- Window moved out of the shared 1440-wide viewBox to CSS positioning — it was
  pushed off-screen entirely at phone widths.
- `storage.js` rethrew a friendly error and discarded the original. Now passes
  `{ cause: err }`. **Caught by ESLint, not by me** — `preserve-caught-error`.

### Not done / next

- Phase 2 (tree view) not started. The shelf pot click is the seam it attaches to.
- `weekly-update.md` still untracked — convert to `DECISIONS.md` or delete.
- `BUILD_SPEC.md` and `CLAUDE.md` not yet committed.

### Ask Claude about

- Five open Phase 1 quiz questions, unanswered: why `getTrees()` is `async`; why
  `createTree` returns the row instead of refetching; the argument *against*
  `readList` swallowing parse errors; why session counts live in `App.jsx`; and
  where `crypto.randomUUID()`'s secure-context requirement would bite.
- Nothing sways in Phase 1 — all three `TreeSVG` call sites pass `idle={false}`,
  so `canopy-sway` is defined but never active. An earlier generated doc claimed
  otherwise. Worth remembering that generated summaries need checking.
