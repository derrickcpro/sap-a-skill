# SkillTree

A cozy, private learning diary. Each skill you are learning is a sapling in a pot inside a
warm room. You do not write journal entries — you _teach_ your sapling what you learned, and
it grows from the explaining.

![The room, with a sapling mid-conversation](docs/screenshot.png)

_The tree view: every branch is a breakthrough, every leaf a smaller step, all of it derived
from the sessions rather than stored._

An LLM plays the sapling — a curious student who asks one question at a time (the Feynman
technique: you learn by explaining). When you end a session it is classified as a breakthrough
or a small step, and the tree grows a branch or a leaf. No streaks, no points, no badges, no
social features, by design.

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
npm run lint            # eslint
npm run check:tree      # tree geometry: determinism, bounds, derivation rule
npm run check:classify  # the classifier's defensive parsing
```

## Architecture

```mermaid
flowchart TB
    subgraph browser["Browser"]
        App["App.jsx<br/>screen routing + tree state"]
        Home["HomeScreen<br/>room, shelf, planting"]
        Tree["TreeView<br/>TreeSVG"]
        Chat["ChatScreen<br/>MessageBubble"]
        Layout["treeLayout.js + seededRandom.js<br/>pure, deterministic"]
        Store["storage.js<br/>the only file that knows where data lives"]

        App --> Home
        App --> Tree
        App --> Chat
        Tree -- "sessions in, geometry out" --> Layout
        App --> Store
        Chat --> Store
    end

    Store --> LS[("localStorage<br/>trees + sessions")]

    subgraph vercel["Vercel serverless — /api"]
        ChatFn["chat.js<br/>+ rate limit 10/min"]
        ClassFn["classify.js<br/>+ rate limit 5/min"]
        Shared["_claude.js · _http.js · _rateLimit.js"]
        ChatFn --> Shared
        ClassFn --> Shared
    end

    Chat -- "POST { skillName, recentSummaries, messages }" --> ChatFn
    Chat -- "POST { transcript }" --> ClassFn
    Shared -- "ANTHROPIC_API_KEY<br/>server-side only" --> API[["Anthropic Messages API"]]
    ChatFn -. "{ reply }" .-> Chat
    ClassFn -. "{ type, summary }" .-> Chat
```

The browser never talks to Anthropic. It talks to two functions that hold the key, which is
the whole reason the `/api` layer exists.

## Design decisions

Four decisions carry most of this codebase. Each one gave something up.

### Sessions are the single source of truth; the tree is derived at render time

Branches and leaves are never stored. `treeLayout.js` is a pure function from an ordered list
of sessions to SVG geometry, so the same rows always produce the same tree on any device, and
the schema stays two tables instead of four.

**Cost:** the tree's _appearance_ is not versioned. Changing the layout algorithm silently
redraws every existing user's tree — their history is intact but their picture is not the one
they remember. There is also no way to store a hand-adjusted tree, because there is nowhere to
put the adjustment.

### Deterministic seeding from session ids

Each session's id is hashed (xmur3) into a seeded generator (mulberry32) that supplies that
element's wobble — curve, angle jitter, leaf scale and shade. One generator per session, not
one stream per tree, so adding a session never reshapes the growth already on the tree.

**Cost:** the _order_ of the random draws inside each element's code is now load-bearing.
Swapping two `rnd` calls during a refactor silently reshapes every tree that already exists,
and nothing about the code's appearance warns you. `npm run check:tree` catches it after the
fact by asserting that existing branch paths are byte-identical when a session is added.

### One storage interface, settled in Phase 1

`src/lib/storage.js` is the only file that knows where data lives. Every function is `async`
even though localStorage is synchronous, rows use uuid ids and ISO 8601 timestamps and
snake_case columns to match the eventual Postgres schema, and validation lives in the storage
layer rather than only in the UI.

The evidence that this worked: **adding the entire chat feature required zero edits to
`storage.js`.** `ChatScreen` calls the same `addSession` the dev debug panel had been calling
for a phase, and the Supabase swap is still a one-file change.

**Cost:** `async` ceremony over a synchronous store from day one, which a reviewer will ask
about and which needs an answer ready. `getSessions` and `addSession` also sat unused for a
whole phase before anything wrote a session — dead code, carried deliberately.

### Two models, split by where latency lands

`claude-haiku-4-5-20251001` answers the chat, because latency is felt in a conversation and a
1–3 sentence reply does not need a frontier model. `claude-sonnet-5` classifies, because that
call runs behind the 1.4-second farewell animation where its latency is invisible, and
major-versus-minor is a real judgment that shapes the tree permanently — a misjudged major is
a branch that never goes away.

**Cost:** two models means two sets of API rules, and they genuinely disagree. Haiku 4.5
rejects `output_config.effort` with a 400 and is pre-adaptive-thinking; Sonnet 5 has thinking
on by default and must have it switched off explicitly. That is why the tuning lives with each
caller rather than in the shared `_claude.js`, and why an innocent-looking cleanup that unifies
them will break the chat. Conversation quality also now rests on the cheaper model — if the
sapling reads as dim, that is the first thing to reconsider, before the prompt.

## Deploying to Vercel

### Environment variables

| Variable            | Value        | Environments                     | Notes                       |
| ------------------- | ------------ | -------------------------------- | --------------------------- |
| `ANTHROPIC_API_KEY` | `sk-ant-...` | Production, Preview, Development | Server-side only. Required. |

That is the whole list. Three things about it:

- **Never prefix it with `VITE_`.** That prefix is what tells Vite to inline a variable into
  the client bundle, which would publish the key to every visitor. The name has no prefix
  precisely so this cannot happen by accident.
- **Set it for all three environments** or preview deployments will return a 500 the moment
  anyone sends a message. `api/_claude.js` checks for the key and returns a readable error
  rather than a raw 401, but a readable error is still a broken sapling.
- **No Supabase keys.** Persistence is still localStorage — Phase 4 was skipped by choice, so
  there is no database to hold credentials for.

Verify after deploying: `curl -s https://<your-deployment>/api/chat` should return the
`405` "only accepts POST" JSON, not a 404. A 404 means the functions were not detected.

### No `vercel.json`

There isn't one, deliberately. Vercel's Vite preset already detects `vite build` → `dist/`,
and serves each file in `api/` as a Node function; `"type": "module"` in `package.json` makes
the ESM `export default handler` signature correct as-is. A config file restating the defaults
is one more thing to maintain and get wrong.

Files under `api/` beginning with `_` are helpers, not routes — Vercel serves every other file
in that directory as an endpoint, which is what keeps `_claude.js`, `_http.js`, and
`_rateLimit.js` off the network.

### Rate limiting

Both routes cap requests per IP: 10/minute for chat, 5/minute for classify, returning a
friendly warm-amber message when exceeded. The counters are an in-memory `Map`, which means
each serverless instance has its own — Vercel running four instances allows roughly four times
the limit, and a cold start resets it.

**Cost, stated plainly:** this is a speed bump against an accidental loop, not a wall against
anyone deliberate. Real enforcement needs state outside the instance (Upstash or Vercel KV,
one `INCR` with a TTL), which is a dependency and a service this project does not have.

## Files

```
api/                          # Vercel serverless functions — the only place the key exists
├── _claude.js                # the single call to the Anthropic API
├── _http.js                  # POST-only, size cap, 30-turn cap (Section 6c)
├── _rateLimit.js             # per-IP counters, in-memory
├── chat.js                   # POST /api/chat     -> { reply }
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
scripts/                      # plain node scripts, no test-runner dependency
├── check-determinism.mjs     # tree geometry
└── check-classify.mjs        # defensive classification parsing
```

## Design notes

Palette and type follow the spec's "Cozy Home" direction: cream `#FAF3E3`, wood `#5C4A32`,
sage `#7A9B76` / `#A8C09A`, terracotta `#C77B58`, amber `#E8A552` for warnings — never red.
Quicksand for headings, system sans for body. Tokens live in `@theme` in
`src/styles/index.css`, which is how Tailwind v4 generates the `bg-sage` / `text-bark` /
`rounded-cozy` utilities; there is no `tailwind.config.js`.

Motion is deliberate and quiet: a newly planted sprout unfurls once, the big tree sways very
slightly, and shelf pots hold still — a dozen swaying pots reads as restless rather than calm.
All of it is disabled under `prefers-reduced-motion`.

## Not built

Supabase auth and persistence, and session history in the tree view. Both were skipped by
choice rather than deferred. Out of scope entirely: streaks, points, badges, social features,
monthly summaries.
