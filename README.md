# SkillTree

A cozy, private learning diary. Each skill you are learning is a sapling in a pot inside a
warm room. You do not write journal entries — you _teach_ your sapling what you learned, and
it grows from the explaining.

## Running it

> **Use `vercel dev`, not `npm run dev`.** The teach-back chat calls two serverless
> functions under `/api`. Vite does not serve those, so `npm run dev` returns 404 for every
> message and the sapling looks broken. This trips up everyone who clones the repo.

```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local
vercel dev
```

`vercel dev` needs the Vercel CLI (`npm i -g vercel`). `.env.local` is gitignored; the key is
read only in `api/`, server-side, and appears nowhere under `src/` or in the built bundle.

`npm run dev` is still fine for everything except the chat — the room, planting, and the tree
view all work without a key.

```bash
npm run build           # production build into dist/
npm run preview         # serve the build locally
npm run check:tree      # tree geometry: determinism, bounds, derivation rule
npm run check:classify  # the classifier's defensive parsing
```

## What works

- A layered SVG room: wall, window with sky and hills, wooden floor. No raster images.
- An empty pot. Tap it and it opens a name field (1–50 characters).
- Naming a skill plants a sapling; its sprout unfurls with a short scale animation.
- A shelf listing every planted sapling, each drawing its own tree in miniature.
- A tree view: the tree at full size, derived entirely from its session history.
- A teach-back chat. The sapling opens, asks one question at a time, and ending the session
  classifies it as a breakthrough or a small step — a branch or a leaf — and grows the tree.
- Everything survives a reload.

**Not yet verified in a browser:** the chat end-to-end. Built and passing its checks, but no
one has held a real conversation with a sapling yet.

## Files

```
api/                          # Vercel serverless functions — the only place the key exists
├── _claude.js                # the single call to the Anthropic API
├── _http.js                  # POST-only, size cap, 30-turn cap (Section 6c)
├── chat.js                   # POST /api/chat    -> { reply }
└── classify.js               # POST /api/classify -> { type, summary }
src/
├── App.jsx                   # owns tree state, routes between three screens
├── lib/
│   ├── storage.js            # localStorage today, Supabase later — same functions
│   ├── treeLayout.js         # pure: ordered sessions -> branch and leaf geometry
│   └── seededRandom.js       # deterministic jitter, seeded per session id
├── components/
│   ├── RoomBackdrop.jsx      # wall, window, floor
│   ├── HomeScreen.jsx        # greeting, shelf, planting flow
│   ├── PotShelf.jsx          # the grid of pots, each a miniature tree
│   ├── TreeSVG.jsx           # renders whatever treeLayout derives
│   ├── TreeView.jsx          # one tree, full size
│   ├── ChatScreen.jsx        # the teach-back
│   ├── MessageBubble.jsx     # one line of the conversation
│   └── DebugPanel.jsx        # dev-only; dropped from production builds
└── styles/index.css          # design tokens (@theme) and animations
```

Files under `api/` beginning with `_` are helpers, not routes — Vercel serves every other
file in that directory as an endpoint.

## The storage decision

`src/lib/storage.js` is the only file that knows where data lives. It exposes four functions:

```js
getTrees()                    // -> [{ id, skill_name, created_at }]
createTree(skillName)         // -> the created tree
getSessions(treeId)           // -> [{ id, tree_id, transcript, classification, summary, created_at }]
addSession({ treeId, ... })   // -> the created session
```

Three things make the later swap to Supabase a one-file change:

1. **Every function is `async`**, even though localStorage is synchronous. Callers already
   `await`, so adding a network round trip changes no call sites.
2. **Rows use the future database's shapes** — uuid ids, ISO 8601 timestamps, snake_case
   columns. No field renaming later, and ids do not change type.
3. **Validation lives in the storage layer**, not only in the UI, because Postgres will
   enforce `char_length(skill_name) between 1 and 50` with a CHECK constraint. Same rule at
   the same layer means behaviour does not shift when the backend does.

`getSessions` and `addSession` exist already even though nothing writes a session yet. The
shelf needs the read path for its counts, and settling the interface early is what keeps the
swap boring.

## Design notes

Palette and type follow the spec's "Cozy Home" direction: cream `#FAF3E3`, wood `#5C4A32`,
sage `#7A9B76` / `#A8C09A`, terracotta `#C77B58`, amber `#E8A552` for warnings — never red.
Quicksand for headings, system sans for body. Tokens live in `@theme` in
`src/styles/index.css`, which is how Tailwind v4 generates the `bg-sage` / `text-bark` /
`rounded-cozy` utilities; there is no `tailwind.config.js`.

Motion is deliberate and quiet: a newly planted sprout unfurls once, the big pot sways very
slightly, and shelf pots hold still — a dozen swaying pots reads as restless rather than calm.
All of it is disabled under `prefers-reduced-motion`.

## Not built yet

Supabase auth and persistence, session history in the tree view, rate limiting on the two API
routes. Out of scope entirely: streaks, points, badges, social features, monthly summaries.
