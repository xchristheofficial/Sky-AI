# The capability scoreboard

```bash
npm run eval
```

prints 177 real questions and the answer Sky must produce from the pack alone, then a
timing per case and a total:

```
capitals
  ✓ What is the capital of Kenya?
  …
must stay silent
  ✓ Who wrote Hamlet?
  …

108/108 cases answered from the pack in 150 ms (1.4 ms each)
```

`tests/eval.test.mjs` runs the same cases, so a regression fails the build rather than only
showing up when someone remembers to look.

## A case is a file

Cases live one per file under `scripts/eval/cases/`, named after the question:

```
scripts/eval/cases/001-what-is-the-capital-of-kenya.mjs
scripts/eval/cases/091-where-is-atlantis.mjs
```

```js
// What is the capital of Kenya?
export default {
  q: "What is the capital of Kenya?",
  answer: "The capital of Kenya is **Nairobi**.",
};
```

Five fields, any one of which is the expectation:

| field | meaning |
| --- | --- |
| `answer` | the exact string the reader sees |
| `matches` | a pattern the answer must satisfy (for anything with a clock in it) |
| `context` | no direct answer, but these notes must reach the model |
| `silent` | no reference answer at all — the model handles it |

A case is **read, not executed**: the loader parses the literal, so a case file cannot run
code at scoreboard time. `scripts/eval/families.json` records which section each case
belongs to, so the report still prints as sections.

## Adding a case

1. Write the file, named `NNN-<question-slug>.mjs`, with the next number.
2. Add its name to a family in `scripts/eval/families.json`.
3. Run `npm run eval`. If it fails, the pack is wrong or the expectation is.

Two tests guard the arrangement: every case file is indexed by exactly one family, and every
case expects something.
