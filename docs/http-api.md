# The HTTP API

Eleven serverless functions under `api/`, each a default-exported handler. The browser
calls them through `src/lib/api.ts`, which adds the Supabase session token and normalises
errors.

| route | method | what it does |
| --- | --- | --- |
| `chats` | GET / POST / PATCH / DELETE | conversation list and messages for the signed-in workspace |
| `prompts` | GET | starter prompts for the empty state |
| `modes` | GET | the four answer modes and their token budgets |
| `response` | POST | the answering stream (below) |
| `search` | POST | web results for Search mode, with snippets and citations |
| `images` | POST | text-to-image, through the native renderer |
| `vision` | POST | describe or read an attached image |
| `voice` | POST | speech for a spoken reply |
| `attachments` | POST | extract text from a document or archive |
| `workspace` | GET | the anonymous workspace id the app stores in the session |
| `health` | GET | whether the reference pack shipped: shard count, size, rows per kind |
| `db-*` | — | helpers, not routes: `db-client.js`, `db-wake.js` |

## Running the routes locally

`npm run dev` serves the app and the routes: `vite.config.ts` mounts a middleware that imports
the handler in `api/<name>.js` and hands it a Vercel-shaped request (`method`, `headers`,
`body`, `query`) and response (`status`, `json`, `send`, `setHeader`, `write`, `end`). Anything
that reads only the repository — `/api/health` is the example — answers in development exactly
as it does in production.

Two things make the preview usable without a database or a model:

- **A workspace on disk.** `dev/workspace.ts` answers `workspace`, `chats`, `prompts` and `modes`
  with the same shapes and the same refusals as `api/`, and stores everything in
  `.dev-workspace.json` (gitignored). Without it the app opens, asks `POST /api/workspace`,
  gets a 503 and shows "Sky couldn't connect to your workspace" — a preview nobody can type
  into.
- **The reference layer for `/api/response`.** `dev/respond.ts` does what the real handler does
  before it touches the model: ask `knowledgeFor` and stream the packed answer. A question the
  pack cannot answer gets the same fallback text production writes when inference fails, so
  the blank-bubble case is visible rather than silent. No tokens are generated: there is no
  model in a checkout.

A workspace id that the dev store has never seen is **adopted** rather than refused: the store
is throwaway (deleted with the checkout, or dropped by a sandbox that did not keep a
gitignored file) while a browser keeps the id it was given. `api/` still answers 404 there, and
the client heals from that by opening a fresh workspace.

Every API request the dev server answers is logged in the Vite terminal, because a preview that
fails in a browser and works in curl is a question about what the browser actually sent:

```
[api] POST /workspace → 201 (2 ms) workspace=none
[api] GET /workspace → 200 (1 ms) workspace=header
[api] POST /response → 200 (14 ms)
```

`workspace=` is which of the three transports carried the id — `bearer`, `header`
(`X-Sky-Workspace`), or `envelope` (the `?desktop=1` text/plain body) — and `none` when a
request arrived without one. All three are read in the same place: `workspaceOf()` in
`server/desktop-request.js`.

Every other route needs the deployment environment and says so in JSON instead of failing
silently:

```json
{"error":"This route needs the deployment environment","detail":"supabaseUrl is required.","hint":"Set SKY_API_PROXY=https://your-deployment.vercel.app to send /api there instead."}
```

Before this middleware existed, Vite served `api/health.js` as a module: the browser asked for
JSON and got JavaScript, and every route looked broken in development while being fine in
production.

## `POST /api/response`

The only route that streams. The body carries the turns, the mode key, the standing
preferences, `web`, `voice`, and the caller's IANA `zone` (so "what time is it" works
without naming a city). The response is newline-delimited JSON:

```json
{"status":"Thinking"}
{"piece":"Nairobi"}
{"done":true}
```

Before the model is touched, `knowledgeFor` is asked. If the pack answers, the single
`piece` is the finished sentence followed by its source link, then `done` — no model, no
tokens, no latency.

Other fields the client may see: `{"status":"Using the compact model","reason":"capacity"}`,
and `{"error":"…"}` for a rejected request.

A stream that fails **after** the first byte does not stop dead. The handler writes one last
piece from `server/fallback.js` and then `done`:

```json
{"piece":"The model is busy with another answer right now. What the reference pack knows about this: The capital of Kenya is Nairobi. Try again in a moment.","fallback":"Reference: Countries List"}
{"done":true}
```

`fallback` is `Reference: <label>` when the pack could answer, and `Sky` otherwise. There is
no unanswered stream: either the model speaks, or the fallback explains why it does not and
which switch (Search) would answer the question instead.

## `GET /api/health`

```json
{ "ok": true,
  "pack": { "built": true, "shards": 102, "megabytes": 7.7,
            "kinds": { "word": 35, "place": 27, "country": 1, "element": 1, "ranking": 1 } },
  "readers": ["quick", "clock", "geography", "profile", "ranking", "codes", "chemistry", "facts", "notes"] }
```

The pack is declared to Vercel with `includeFiles`, which file tracing cannot check — so a
deployment that shipped no pack would look healthy and answer nothing. This route is how you
tell the difference. Counts only: no row, no question and no conversation is reported.

## Model lifecycle

`api/response.js` downloads a pinned GGUF (with its SHA-256), caches it in the function's
own storage, and runs `native/llama`-based inference in a child process. Nothing about a
conversation is sent to a model host: the weights are fetched, the work is local. If the
large model does not fit, the route says so and falls back to the compact one.

## Errors

Every handler answers with `{ error }` and a status that matches: 400 for a malformed body,
401 for no session, 429 when the model is busy, 503 when inference is unavailable. The
client shows the message and a Retry action.
