# SkillTree

A private learning diary. Each skill is a sapling in a pot inside a warm room.
The user does not write journal entries — they *teach* their sapling what they
learned (Feynman technique), and it grows from the explaining.

Full spec: @BUILD_SPEC.md — read it before implementing any phase, and follow its
Section 2 Global Rules on every task.

## Commands

```bash
vercel dev       # THE ONE TO USE from Phase 3 on — Vite + the /api routes
npm run dev      # vite only; /api/* returns 404, so the chat cannot work
npm run build    # production build
npm run lint     # eslint — must be clean before committing
npm run format   # prettier
npm run check:tree      # tree geometry: determinism, bounds, derivation rule
npm run check:classify  # the classifier's defensive parsing
```

**`npm run dev` cannot run the chat.** Vite does not serve `/api`, so every
message returns a 404 that reads like a broken sapling. Use `vercel dev`, which
runs the Vite dev server and the serverless functions together. It needs
`ANTHROPIC_API_KEY` in `.env.local` (gitignored — the key never goes in the repo
or in any file under `src/`).

## Architecture

- **`src/lib/storage.js` is the only file that knows where data lives.** Currently
  localStorage; Supabase later. Every function is `async` even though localStorage
  is synchronous, so the swap changes no call sites. Rows use uuid ids, ISO 8601
  timestamps, and snake_case columns to match the future Postgres schema.
  Validation lives here, not only in the UI.
- **Branches and leaves are never stored.** They are derived from classified
  sessions at render time by a pure function. Same sessions in, same tree out.
- **Tailwind v4** — no `tailwind.config.js`. Design tokens live in `@theme` in
  `src/styles/index.css`, which is what generates `bg-sage`, `rounded-cozy`, etc.
- **State is React built-ins only.** No Redux or Zustand without asking.

## Conventions

- Explain after building: briefly cover structure and non-obvious decisions.
- Small, readable files. ~150 lines per component where reasonable.
- No new dependencies without asking first. Propose, don't install.
- Comment the *why*, not the obvious *what*. The author is learning React.
- Never put the Anthropic API key in frontend code. All LLM calls go through the
  serverless functions in `/api`.
- Ask before assuming if a spec is ambiguous.
- Show a plan and wait for approval before writing code.

## Working with me

I am building this to discuss in interviews, so I need to be able to defend every
decision in it. Two things follow from that:

- **After building anything, quiz me on it.** Include at least one question of the
  form "where does this break" or "what would you change".
- **Every decision you record must name its cost**, not just its benefit. If a
  decision appears to have no downside, say so rather than inventing one.

## PROGRESS.md — update it every session

`PROGRESS.md` is the handoff between this project and the chat assistant I use for
planning and review. It must stay accurate without me asking.

At the end of any session that changed code, add an entry using the `/log`
command's format. Ground it in `git log` and `git diff --stat`, not in what we
discussed. State the phase firmly — if you cannot tell which phase, write
`Phase: UNCLEAR — ask me`. Separate what was verified by running a command from
what was assumed.

Then commit and push it, so the chat assistant can read it from GitHub.

## Phase status

- **Phase 0 — scaffold: complete, merged to main.** Vite + React + Tailwind v4,
  design tokens in `@theme`.
- **Phase 1 — room, shelf, planting: complete, merged to main.** Commits
  `a20b107`, `dae40fc`.
- **Phase 2 — tree rendering engine: complete, merged to main.** Commits
  `2ed2489`, `d6102ec`. `treeLayout.js` derives all geometry from sessions;
  `TreeSVG` renders it; `TreeView` is screen 2; a dev-only debug panel behind
  `import.meta.env.DEV` grows fake sessions through `storage.addSession`.
  Geometry verified by `npm run check:tree`; appearance verified by me in the
  browser — all four growth stages, identical render after a refresh, and the
  shelf miniatures.
- **Phase 3 — chat + serverless proxy: complete, verified in a browser by me.**
  `api/chat.js`, `api/classify.js`, `api/_claude.js`, `api/_http.js`,
  `ChatScreen`, `MessageBubble`, and the wiring through `App.handleGrew`.
  Verified under `vercel dev`: a real conversation, ended the session, watched a
  branch grow, confirmed it persisted across a refresh. **Both negative cases
  verified too** — abandoning mid-conversation saves nothing, and ending a
  session with no messages saves nothing. Geometry and the classifier's parsing
  are covered by `npm run check:tree` and `npm run check:classify`; the key and
  both model ids are absent from `src/` and from the production bundle.
  - **Two models, split by where latency lands.**
    `claude-haiku-4-5-20251001` for `api/chat.js`: latency is felt in
    conversation, and a 1–3 sentence reply does not need a frontier model.
    `claude-sonnet-5` for `api/classify.js`: that call runs behind the 1.4s
    farewell animation so its latency is invisible, and major-vs-minor is a real
    judgment that shapes the tree permanently — a misjudged major is a branch
    that never goes away. One named `MODEL` constant per file.
  - **The two models need different request shapes, so the tuning lives with the
    caller, not in `_claude.js`.** Haiku 4.5 **rejects `output_config.effort`
    with a 400** and is pre-adaptive (thinking is off when the field is simply
    omitted); Sonnet 5 has thinking on by default and accepts `effort`. The
    shared caller omits `thinking` and `effort` unless a caller passes them.
    Do not "tidy" that omission in `chat.js` — it is load-bearing.
- **Phase 4 — Supabase persistence & auth: skipped by choice.** No time before
  interviews. The point Phase 4 would have proved is already evidenced: Phase 3
  added an entire chat feature and required **zero edits to `storage.js`**, so
  the storage-interface story can be told from what exists. Persistence stays
  localStorage. Do not build it unless I say otherwise.
- **Phases 5 and 6 — demo mode, polish pass: skipped by choice.** Not deferred,
  not forgotten. Do not build them unless I say otherwise.
- **Phase 7 — ship: trimmed to three items, all complete.** Per-IP rate limiting
  on both API routes (`api/_rateLimit.js`; 10/min chat, 5/min classify,
  in-memory and therefore per-instance — a speed bump, not a wall); a README
  with a mermaid architecture diagram, a screenshot at `docs/screenshot.png`, and
  a Design decisions section that names each cost; and a production env-var
  checklist for Vercel. **No `vercel.json`** — the Vite preset already covers the
  defaults, and its absence is deliberate.
  - Not built, per the trim: the spec's step-by-step deploy walkthrough.
  - Backlog item still open: add `.gitattributes` with `* text=auto eol=lf`. The
    repo stores LF, this machine checks out CRLF, so without it every file shows
    as modified on another machine.

Out of scope entirely — do not build unless asked: streaks, points, badges, any
social feature, monthly summaries.
