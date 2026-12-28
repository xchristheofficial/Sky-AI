# Answering

`knowledgeFor(db, turns, now, zone)` in `server/knowledge.js` is the whole policy. It
tries, in this order:

1. **A follow-up, rebuilt.** "And the currency?" after "capital of Kenya" becomes "what is
   the currency of kenya" before any reader sees it. A follow-up that names its own subject
   ("and the capital of Brazil?") keeps it; one that names a bare new subject ("what about
   Brazil?") is left to the model. See `server/answers/follow.js`.
2. **The clock.** "What time is it in Tokyo", "what day is it in Kenya", "what time zone is
   Nairobi on". The only answer that depends on `now`, so it goes first. A country answers
   with its capital's clock and says so. See `server/clock/`.
3. **Two facts about one subject.** "the capital and currency of Kenya" splits into two
   questions, both must answer, or nothing is returned. See `server/answers/compound.js`.
4. **Distance and population**, from the packed GeoNames records, with the 8× dominance
   rule: Austin, Texas answers; two comparable Springfields ask which. A country is never
   treated as a misspelled city. See `server/geo/`.
5. **The reference readers**: membership (is X in Y), geography (capital, currency,
   continent, where is), chemistry (symbol, number, configuration), then the fact readers
   (country details, element properties, word relations). Each is offered the cleaned
   question, then — only if nothing answered — the intent-repaired reading of it.
6. **Stand-aside rules.** A question with a checkable single answer that the pack does not
   hold (authorship, an element it does not have, a capital it cannot find) returns
   `undefined` rather than glossary notes about the words in it. `FACT_SHAPES` covers the
   facts readers; three regexes cover capitals, symbols and authorship.
7. **Notes for the model.** Otherwise the question gets context: matching public subject
   notes, then short glosses of its own words, capped at 1,450 characters. A definition
   question gets the WordNet gloss as a note, not as an answer.

## The rules that keep it honest

- **Silence is a value.** Every reader returns `undefined` rather than a plausible number:
  no population for a country, no mass for "unobtainium", no clock for a place without a
  zone.
- **A country is not a city.** `population of Kenya` used to answer for Kenda, India,
  because "kenya" is one slip from a real town. Place lookups run exact-only when the term
  is an exact country name.
- **Ambiguity is asked, not guessed.** When the leading place is not 8× the next, the
  answer is "Several places are called X. Do you mean …?"
- **A repair cannot invent.** The intent repair only rewrites words the dictionary does not
  know, at most twelve of them, and only after a first attempt found nothing.
