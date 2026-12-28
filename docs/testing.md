# Testing

Three suites, each for a different kind of failure.

```bash
npm test              # both suites
npm run test:server   # node --test "tests/**/*.test.mjs", no network, no pack required
npm run test:client   # vitest + jsdom
npm run check         # lint, build, both suites, and the scoreboard
```

## The reference suite (`tests/`)

| file | protects |
| --- | --- |
| `knowledge.test.mjs` | the lookup contract: rows, folding, silence, ambiguity |
| `knowledge-shards.test.mjs` | a missing shard degrades, it does not throw |
| `knowledge-missing.test.mjs` | a checkout with no pack answers nothing and warns once |
| `pack-shape.test.mjs` | the builder, the loader and the fixture agree on every shard |
| `pack/` | the byte format, the typo walk, the shard paths |
| `text/` | the two folds every lookup depends on |
| `answers/` | membership, chemistry, compound questions, follow-ups |
| `answers/profile/` | area, borders, names, landlocked/domain/coordinates, latitude and longitude — one file per reader |
| `quick/` | arithmetic, percentages and conversions, one file per kind |
| `dates/` | date parsing, calendar arithmetic, and the date questions |
| `answers/ranking/` | superlatives, comparisons, counts — the questions with no name to look up |
| `codes.test.mjs` | country and language codes, and that "country code" is never a domain |
| `any-question.test.mjs` | for any input at all: no throw, no hang, no half-answer, no injected role |
| `fallback.test.mjs` | what gets said when the model cannot answer, and which switch to flip |
| `api-response.test.mjs` | the chat handler refuses what it cannot serve, and says why |
| `health.test.mjs` | `/api/health` against the pack that is actually on disk |
| `pack-properties.test.mjs` | every packed fact still answers, in one sentence, reachable by typing |
| `swarm/` | the fan-out, the vote, the arbitration, the trace, the place candidates |
| `corpus.test.mjs` | every generated pair is answered by the app with the same words |
| `facts.test.mjs`, `facts/` | country details, element properties, relations |
| `clock.test.mjs`, `clock/` | times, zones, and the refusals |
| `geo.test.mjs`, `geo/` | distances, populations, the 8× rule |
| `prompt.test.mjs`, `prompt/` | the ChatML skeleton, the budget, the recap |
| `eval.test.mjs` | the scoreboard, case by case |
| `desktop-request.test.mjs` | what a desktop action may not ask for |

The glob is recursive on purpose: `tests/*/*.test.mjs` silently skipped every reader test
one directory deeper (`tests/answers/profile/`, `tests/answers/ranking/`), which is 40 tests
that existed and never ran. `npm test` runs 270 of them now, and a suite that does not run is
worth less than no suite at all.

Most readers accept an optional `lookup`, so they are tested against a handful of rows
instead of the 7 MB pack. `tests/fixture-pack.mjs` writes a real sharded pack when a test
wants the whole path.

## The client suite (`tests/client/`)

Vitest with jsdom. `assistant.test.ts` covers the intent detection, `answer-text.test.ts`
the streaming cleanup, `stream.test.ts` the real stream against a mocked server,
`conversations.test.tsx` the screen-reader announcements, `quick.test.ts` the exact answers,
`dates.test.ts` calendar arithmetic, `skyact.test.ts` the workspace tool surface.

## What is not tested here

The native runner and the image renderer need weights and a CPU that can run them; they are
exercised by hand against the deployed function. The rule everywhere else is that anything
which can be decided from strings has a test.
