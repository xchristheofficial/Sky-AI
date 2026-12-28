# Answering

`knowledgeFor(db, turns, now, zone)` in `server/knowledge.js` is the whole policy. It
tries, in this order:

0. **An exact answer.** Arithmetic, percentages, unit conversions and date arithmetic are
   computed before anything is looked up — see [exact-answers.md](exact-answers.md). A
   question with one right answer should not be answered by a model that guesses at sums.
1. **A follow-up, rebuilt.** "And the currency?" after "capital of Kenya" becomes "what is
   the currency of kenya" before any reader sees it. A follow-up that names its own subject
   ("and the capital of Brazil?") keeps it; one that names a bare new subject ("what about
   Brazil?") is left to the model. See `server/answers/follow.js`.
2. **The clock.** "What time is it in Tokyo", "what day is it in Kenya", "what time zone is
   Nairobi on". The only answer that depends on `now`, so it goes first. A country answers
   with its capital's clock and says so. See `server/clock/`.
3. **Several facts about one subject.** "the capital, currency and area of Kenya" splits into
   one question per named field — two to four of them — they are answered in parallel, and
   the answer is joined only when every part answers. See `server/swarm/parts.js` and
   [swarm.md](swarm.md).
4. **Distance and population**, from the packed GeoNames records, with the 8× dominance
   rule: Austin, Texas answers; two comparable Springfields ask which. A country is never
   treated as a misspelled city. See `server/geo/`.
5. **The reference readers**: membership (is X in Y), geography (capital, currency,
   continent, where is), country profiles (area, neighbours, official name, demonym, the name
   in another language, landlocked, domain, coordinates, latitude and longitude), rankings (largest, smallest, most
   populous, counts and comparisons), chemistry (symbol, number, configuration), then the
   fact readers (country details, element properties, word relations). Each is offered the
   cleaned question, then — only if nothing answered — the intent-repaired reading of it.

   Codes are their own reader: "the country code for Kenya" is ISO 3166 (`KE`, `KEN`), "the
   code for Swahili" is ISO 639 (`swh`), and the standard travels with the code so the answer
   can be checked. The dialling prefix is a different question and stays with the country
   facts. See `server/answers/codes.js`.

   Rankings are the one family that is not a name lookup: "the largest country" has no term
   to search for, so the pack carries the precomputed answer instead — ten rows of ranked
   countries by area, per-continent rankings, the top cities of every country, and the counts
   (247 countries, 45 landlocked, 118 elements), and — because a continent is neither a
   country nor a name — the biggest cities of each continent, so "the biggest city in Africa"
   answers without a lookup at all. It costs 246 rows and answers in the same microsecond as
   a lookup.
6. **Stand-aside rules.** A question with a checkable single answer that the pack does not
   hold (authorship, an element it does not have, a capital it cannot find) returns
   `undefined` rather than glossary notes about the words in it. `FACT_SHAPES` covers the
   facts readers; three regexes cover capitals, symbols and authorship.
7. **Notes for the model.** Otherwise the question gets context: matching public subject
   notes, then short glosses of its own words, capped at 1,450 characters. A definition
   question gets the WordNet gloss as a note, not as an answer.

## What answers what

| if you ask | it is answered by |
| --- | --- |
| `17 times 23`, `half of 40`, `5 miles in km`, `15% of 240` | `server/quick/` — computed, no lookup |
| `days until Christmas`, `what date is 30 days after …`, `is 2028 a leap year` | `server/dates/` — counted, no clock unless the question needs one |
| `capital of Kenya`, `is Kenya in Africa`, `area of Brazil` | the reference readers over the pack |
| `the country code for Kenya`, `the code for Swahili` | `server/answers/codes.js` — ISO 3166 and ISO 639 |
| `the biggest city in Africa`, `how many countries are landlocked` | the precomputed ranking rows |
| `the latitude of Nairobi`, `distance from Nairobi to Mombasa` | the packed place records |
| a topic, an author, an opinion, code, a poem | the model — with whatever notes the pack could give it |
| anything live (`news`, `price`, `who is the president`) | the model with Search on; without it, the answer says so |

`npm run ask -- "…"` prints which of these answered, for any question you care to try.

## When nothing can answer

A reader that stays silent is not a dead end: the question goes to the model with whatever
notes the pack could give it. But the model is not always there — busy, out of disk, a
binary that will not load, a stream that dies mid-sentence. `server/fallback.js` is what
gets written then, and it is never "something went wrong":

- **A reference answer, if there is one.** "The model is busy with another answer right now.
  What the reference pack knows about this: The capital of Kenya is Nairobi." Exact, and not
  the model.
- **The switch that would answer it.** A question about something live — news, prices, a
  current officeholder — says to turn on **Search** and ask again.
- **A next step.** Everything ends with "Try again in a moment."

The failure that happens *after* the stream has started is the important one: the client
already has an open message, so the handler finishes it with this text (`failurePiece`) and
`done: true` rather than leaving a half-written bubble and an error. The reason code
(`capacity`, `storage`, `runtime`, `timeout`, `model`) comes from the error itself, so the
sentence matches what actually happened.

## The rules that keep it honest

- **Silence is a value.** Every reader returns `undefined` rather than a plausible number:
  no population for a country, no mass for "unobtainium", no clock for a place without a
  zone.
- **A country is not a city.** `population of Kenya` used to answer for Kenda, India,
  because "kenya" is one slip from a real town. Place lookups run exact-only when the term
  is an exact country name.
- **Ambiguity is asked, not guessed.** When the leading place is not 8× the next, the answer
  is "Several places are called X. Do you mean …?" with each candidate's population beside
  it, so the reply can be one word.
- **A database is not a dependency of an answer.** The subject notes are the only database
  read on the pack path; if it fails, the notes are empty and the pack still answers. A
  deployment with a broken database answers everything the pack holds.
- **A repair cannot invent.** The intent repair only rewrites words the dictionary does not
  know, at most twelve of them, and only after a first attempt found nothing.
