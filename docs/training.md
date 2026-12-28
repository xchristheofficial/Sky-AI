# Training, honestly

There is no fine-tuning in this repository, and this page says exactly why, what exists
instead, and what a fine-tune would look like if it were wanted.

## Why the weights are not trained here

Sky's model runs on CPU inside the deployment: a 0.6B–1.7B GGUF downloaded at first use and
executed by a native runner. Training even a LoRA adapter for that model needs a GPU, a
tokeniser pass over the data and a training framework — none of which exist in this
environment, and none of which could run on the request path. Anything that claimed to
"train" here would be a script that pretends.

What *is* trained, in the sense of being optimised against a measurement, is everything above
the weights:

| layer | how it is improved | evidence |
| --- | --- | --- |
| the pack | rebuilt from larger sources | `npm run bench:knowledge` |
| the readers | one test per module, one case per question | `npm run test:server`, `npm run eval` |
| the prompt | the budget and the guardrails, changed only with a case behind it | `tests/prompt.test.mjs` |
| the swarm | weights and thresholds written down and tested | `tests/swarm/` |

## The corpus

```bash
npm run corpus        # corpus/sky-corpus.jsonl — 393,944 pairs, 82 MB, ~2 s
```

Every row of the pack becomes the question it answers, in the shape a ChatML fine-tune
expects:

```json
{"messages":[{"role":"user","content":"What is the population of Nairobi?"},
             {"role":"assistant","content":"About **2,750,547** people live in Nairobi, Kenya (city population, GeoNames)."}],
 "kind":"place","term":"Nairobi"}
```

| kind | pairs |
| --- | --- |
| word | 145,187 |
| relation | 109,210 |
| place | 102,594 |
| country | 34,323 |
| element | 2,013 |
| currency | 302 |
| language | 40 |
| ranking | 246 |
| quick | 29 |

The generator (`scripts/corpus/records.mjs`) is one function per kind, and it is *not*
free-form: `tests/corpus.test.mjs` regenerates the questions for Kenya, Japan and Iceland,
eight ranking rows and the exact answers, from the real pack and asserts the app answers each one with
exactly the string in the corpus. A pair that disagreed with the app would teach the model to
contradict it.

The output is gitignored. It is derived data, it is 82 MB, and it takes two seconds.

## What a fine-tune would look like

1. Split the corpus 95/5, held out by **term**, not by row — otherwise the same fact appears
   on both sides and the loss is meaningless.
2. Train a LoRA (rank 16) on the 0.6B compact model, two epochs, on the *answers* only.
3. Gate the result with the scoreboard: `npm run eval` must not lose a case, and
   `npm run corpus` round-trip must still pass, or the adapter is not shipped.
4. Ship the adapter beside the pinned GGUF, with its own digest — the same way weights are
   pinned today.

Until that exists, the pack plus the readers answer 180 scored questions in ~250 ms without a
model at all, which is the cheaper way to be right.
