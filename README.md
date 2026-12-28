# Sky AI

A React + TypeScript chat app (Vite) with a serverless API for conversations, image
generation, live lookups, voice and file tools, plus optional native helpers for the
desktop build and for the CPU-only inference pipelines.

The web app is a static bundle; every capability that needs a secret, a model or the
database lives in the serverless functions under `api/`.

What Sky answers without the model is a reference layer, not a prompt trick: 180 scored
questions (capitals, currencies, codes, areas, neighbours, translations, elements,
distances, populations, clocks, sums, dates, definitions) answered in about **250 ms** from
a packed snapshot, with
the reader that answered named and the source linked. `npm run eval` prints the whole
scoreboard; `npm run swarm -- "what countries border kenya"` shows the readers disagreeing.

`reference/` holds a generated page per country, element, currency and language — the same
snapshot the app answers from, made browsable (`npm run build:reference`).

Deeper documentation — the answering policy, the pack, the prompt, the API, the client,
the desktop host, the scoreboard and deployment — lives in [`docs/`](docs/README.md).

## Project layout

```
index.html            Vite entry document (loads /src/main.tsx)
src/
  main.tsx            React bootstrap; enables the native window / PWA hooks
  App.tsx             App shell and chat orchestration
  index.css           Tailwind entry + global styles (the design system)
  components/         Presentational and feature components
    Brand.tsx  ChatTools.tsx  Composer.tsx  Conversations.tsx
    DesktopInstall.tsx  Dialogs.tsx  LiveVoice.tsx  Sidebar.tsx  SkyAct.tsx
    AnswerBody.tsx    Markdown + code renderer, a lazy chunk warmed on reply
    CopyButton.tsx    Shared clipboard button
    skyact.css        Styles for the SkyAct workspace
  lib/                Client-side logic, no JSX
    api.ts            Fetch wrapper + workspace bootstrap
    assistant.ts      Prompting, titles, image/search planning
    attachments.ts    Uploads, PDFs, archives, previews
    dates.ts          Calendar arithmetic: days until, between, or from a date
    desktop.ts        Native-window bridge, install prompt, service worker
    dialog.ts         Dialog plumbing
    liveSpeech.ts     Microphone capture + speech playback
    skyact.ts         Local file/project workspace logic
    types.ts          Shared types
api/                  Vercel serverless functions (one file per /api/<name> route)
  workspace.js  chats.js  response.js  search.js  images.js
  attachments.js  vision.js  voice.js  prompts.js  modes.js
  db-client.js        Supabase client shared by the routes
  db-wake.js          Restore trigger when the database is asleep
server/               Modules used only by the functions
  desktop-request.js  Normalises desktop (text/plain) and browser requests
  knowledge.js        Packed reference library + retrieval
  prompt.js           ChatML prompt assembly, evidence rules, context budget
  fuzzy.js            Bounded typo tolerance over the sharded pack
  clock.js            Local time and date from the packed IANA zones
  geo.js              Distances and city populations from the packed places
scripts/
  build-knowledge.mjs Builds the reference pack (npm run build:knowledge)
  bench-knowledge.mjs Times a cold question against the old single-blob pack
  eval-cases.mjs      The capability scoreboard's questions and expected answers
  eval.mjs            Prints the scoreboard (npm run eval)
tests/                server suites under node:test, client suites under vitest
  client/             assistant + SkyAct behaviour in jsdom (npm run test:client)
inference/            Server-side model code, never bundled into the client
  evidence.js  live.js  paint.js
  paint.cpp  build-paint.py  OpenBLAS.LICENSE  Sana.LICENSE
native/               Optional one-shot text generator for the response function
  sky.cpp  compile.sh  llama.LICENSE
desktop/              Optional native desktop wrapper (Go + Wails)
  host.go  host_test.go  platform_*.go  setup.nsi  build.py
public/               Files served from / (Vite `publicDir`)
  favicon.svg  manifest.webmanifest  sky-worker.js  knowledge-credits.txt
  sky.webp  sky-mobile.webp  sky-night.webp  sky-cloud.webp  avatar.webp
  sky-192.png  sky-512.png   brand art, icons and the cloud mascot
vite.config.ts  vitest.config.ts  tsconfig*.json  eslint.config.js  vercel.json
```

Files that are generated or downloaded at build/deploy time are intentionally not in
source control: `dist/`, `server/knowledge/` (the sharded pack), `inference/sky-paint.gz`,
`inference/layout.h`, `native/sky-linux.gz` and the desktop installers written to
`public/desktop/`. The `public/` icons are committed so the manifest, service worker
and download dialog work without running the desktop build first.

## Commands

```bash
npm install        # install dependencies (use --ignore-scripts on Vercel)
npm run dev        # Vite dev server on http://localhost:5173
npm run build      # tsc -b && vite build  -> dist/
npm run preview    # serve the production build
npm run lint       # eslint
npm test           # server (node:test) then client (vitest)
npm run test:server   # reference pack, prompt, request envelope
npm run test:client   # title, image and search parsing, SkyAct file safety
npm run build:knowledge   # regenerate server/knowledge/ (10.4 MB in 160 shards)
npm run bench:knowledge   # what the sharding buys: cold-question timings
npm run eval              # capability scoreboard: 195 real questions
npm run ask -- "…"        # ask anything and see which layer answered, and why
```

`npm run dev` runs the API too: `vite.config.ts` mounts the handlers under `api/` behind
Vercel-shaped requests, so `/api/health` reports the pack that is on disk. Two dev-only
stand-ins make the preview usable without Supabase or a model — a workspace kept in
`.dev-workspace.json` (`dev/workspace.ts`), and `/api/response` answering from the reference
layer (`dev/respond.ts`), which is what production does before it reaches for a model. To send
`/api/*` to a real deployment instead:

```bash
SKY_API_PROXY=https://your-deployment.vercel.app npm run dev
```

## Reading an answer

The server streams tokens, so the client cleans as they arrive (`src/lib/answer-text.ts`):
a stock opener ("Certainly!", "Sure,") is cut before it can appear, holding a partial
word rather than flashing it; a model that loops on a sentence stops advancing at the
third copy; a closing "Let me know if…" is dropped from the finished answer; and the
transcript repaints at most every 80 ms rather than once per token. Pack
answers never go through this — they are already the finished sentence.

## Teaching Sky facts

`server/knowledge.js` consults a packed reference snapshot before the language model
sees a question, which is what lets Sky answer "what is the capital of Kenya",
"define serendipity", "what is the atomic mass of gold" or "what time is it in Tokyo"
instantly and identically every time. The snapshot is generated, not hand-written:

```bash
npm run build:knowledge     # ~9s, writes server/knowledge/ (160 shards)
```

`scripts/build-knowledge.mjs` reads pinned upstream works (WordNet 3.1 via
`wordnet-db`, Countries via `countries-list` and `world-countries`, ISO 4217 currency
names via `currency-codes` and symbols via `currency-symbol-map`, the PubChem periodic
table via `periodic-table-data`, GeoNames settlements via `all-the-cities`, airports
via `airport-data`, IANA zones via `countries-and-timezones`, the fifty states via
`@stdlib/datasets-us-states-*`, and a spell-checking word list via
`wordlist-english`), folds every term the way the runtime folds a question, and
writes `term<TAB>JSON` rows sorted by UTF-8 term bytes — the layout
`server/knowledge.js` binary-searches without parsing.

Ten kinds of row come out of it:

| shard | answers |
| --- | --- |
| `words/` | definitions, and the sense ranking behind "what is love" |
| `relations/` | synonyms and antonyms of the leading sense |
| `countries` | capital, currency and code, continent, calling code, official languages |
| `currency` / `language` | reverse lookups: which countries use the euro, where French is spoken; currency symbols |
| `elements` | symbol, atomic number, electron configuration, mass, melting and boiling points, density, group, discovery, electronegativity |
| `places/` | where a city is, its coordinates, population and IANA time zone — every settlement of 1 000 people or more |
| `airports/` | the IATA code for a city, which airport a code or a name is, how many airports a country has |
| `states` | capital, abbreviation and the reverse questions for the fifty US states |
| `timezones` | which zones a country keeps, and which countries keep a zone |
| `spelling/` | the letters of a word the dictionary knows, including inflections WordNet does not gloss |

A country name in a clock question ("what time is it in Kenya?") is answered with its
capital's clock, and the answer says so — "It is **16:29** in Nairobi, the capital of
Kenya (GMT+3)." — because a country can span several zones but a capital is one place.
"what time zone is Tokyo in" answers from the same data, and two facts about one subject
("the capital and currency of Kenya") are answered together when both halves resolve,
never one half and a plausible guess.

The pack is **sharded**, not one blob: the small kinds are one file each, and words,
relations, places, airports and spelling are split by the first letter of the term. The
first factual question in a serverless container therefore inflates only what it needs
instead of all 50 MB of rows, and only those shards stay in memory. `npm run bench:knowledge` measures it: a
cold question averages ~9 ms here, against ~85 ms to inflate the single blob, with a
definition paying for one letter's worth of words.

`npm run eval` prints the scoreboard — 195 real questions with the answer each must
produce, the notes a two-sense word must supply, and the questions that must be left to
the model — and `tests/eval.test.mjs` enforces it, so a capability cannot regress
quietly.

A missed term is retried against its sorted neighbourhood (`server/fuzzy.js`), so
"capital of kenyaa" and "where is mombassa" still answer, while short words are left
alone — "teh" is not quietly turned into a different word. A misspelled *intent* word
("capitl of Kenya", "popultion of Tokyo", even the classic "capitol of Kenya") is
repaired against a small vocabulary, but only when the word is not already a real one,
so "county" is never rewritten into "country" to force an answer. `vercel.json` names the pack
in `includeFiles`, because a dynamic `readFileSync` is invisible to Vercel's tracing.

City lookups carry population, coordinates and an
IANA time zone, so "where is Austin" answers Texas directly while "where is
Springfield" asks which one, `server/clock.js` answers local time and dates from the
zone alone, and `server/geo.js` answers "how far is Nairobi from Mombasa" with the
great-circle distance between the two packed coordinates and "what is the population
of Tokyo" with the GeoNames city count — no network, no inference. The client passes the browser's zone with
each reply request, so "what time is it" works without naming a city.
Senses follow WordNet's own frequency ranking, so `love` answers with affection rather
than with its last-listed sense. Sources, transformations and licences are listed in
`public/knowledge-credits.txt`.

Vercel builds the pack during deployment (`buildCommand` in `vercel.json`). Locally it
is git-ignored; without it Sky still chats, it just answers fewer questions from the
reference set.

## Configuration

The functions read these environment variables:

| Variable | Used by | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `api/db-client.js` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `api/db-client.js` | Server-side Supabase key |
| `FULLSTACK_PROJECT_REF` | `api/db-wake.js` | Project reference for restore calls |
| `FULLSTACK_RESTORE_API_URL` | `api/db-wake.js` | Endpoint that wakes a paused database |

Client builds also expose any `VITE_*` / `NEXT_PUBLIC_*` variables (see
`vite.config.ts`). No secret is ever shipped to the browser.

## Native helpers

These are optional and only needed when rebuilding the artefacts they produce.

- `python inference/build-paint.py /path/to/OpenBLAS` rebuilds the SANA renderer
  (`inference/sky-paint.gz`) used by `api/images.js`.
- `bash native/compile.sh <llama.cpp-src> <llama.cpp-build>` rebuilds the text
  runner (`native/sky-linux.gz`) used by `api/response.js`.
- `python desktop/build.py` packages the desktop app for Windows, macOS and Linux.
  Run it between two `npm run build` calls; it reads `dist/` and `public/` and writes
  installers to `public/desktop/`.
