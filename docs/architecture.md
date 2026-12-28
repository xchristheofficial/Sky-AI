# Architecture

Sky is four layers, and each one exists because the layer below it cannot hold the thing
above it.

```
src/            the React app: state, streaming, Markdown, tools
api/            serverless functions: secrets, database, model, search
server/         pure logic the functions call: reference pack, prompt, place answers
inference/      the native model runner (CPU-only, no Python at request time)
native/         the C++ side of that runner
desktop/        a Go host that gives the web app a window and approved OS actions
```

## Why `server/` is separate from `api/`

Everything under `server/` is pure: it takes strings and a lookup function and returns
objects. It never reads a request, a secret or a database row, except for the one module
that deliberately does (`server/topics.js`, which reads the public subject notes). That is
what lets the whole reference layer be tested with `node --test` and no network, and why
the scoreboard can run 108 real questions in 150 ms.

`api/` is the only place that knows about HTTP, Supabase, tokens or the model process.

## Why the pack is read through one function

`lookup(type, term)` in `server/pack/index.js` is the only way into the snapshot. It
decides which shard a term lives in, inflates it once, binary-searches the raw bytes and
falls back to a bounded typo search. Every reader — capital, currency, element, place,
relation, clock — goes through it, so the pack's layout is a private detail of four files
under `server/pack/`.

## Why answers are shaped the same way

Every reader returns `{ answer, context?, label?, link? }` or `undefined`:

- `answer` is the sentence the reader sees, already finished.
- `context` is the same fact without markup, for the model to use on the next turn.
- `label` and `link` credit the source, and are shown under the answer.
- `undefined` means "not mine" — never an error, never a guess.

`knowledgeFor` tries the readers in a fixed order and returns the first answer. Because
every reader can say nothing, the order can be re-read as a policy: see
[answering.md](answering.md).

## What is not here

There is no vector index, no embedding store and no retrieval model. The pack is a sorted
text file per subject; a question is a binary search. That is a deliberate ceiling: it
answers what a reference book answers, instantly and identically, and hands everything
else — reasoning, writing, code, opinions — to the language model with notes attached.
