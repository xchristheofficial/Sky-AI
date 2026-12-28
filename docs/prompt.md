# The prompt

`server/prompt.js` (and the four files under `server/prompt/`) build one ChatML string for
a 1–2B model. The prompt is the product, so it is assembled from named parts:

| file | responsibility |
| --- | --- |
| `text.js` | strip template delimiters from every string; fold whitespace; one-line summaries |
| `rules.js` | what counts as evidence for *this* request (web, document, notes, nothing) |
| `digest.js` | the recap of turns that fell out of the budget |
| `system.js` | the system turn, the budget, and the assembled prompt |

## The budget

| mode | characters of history | recap |
| --- | --- | --- |
| chat | 6,700 | 460 |
| coding | 9,400 | 520 |
| voice | 2,400 | 200 |

The last twelve turns are kept verbatim. Older turns are replaced by the digest: the
earliest question (the topic), the most recent questions, and the opening of the last
answer if there is room. Extractive, deterministic, no model tokens.

## What the system turn asks for

- answer first, in short paragraphs;
- no "Sure"/"Certainly" opener and no closing offer of help (the client strips both
  anyway — two tellings beat one);
- a soft 150-word ceiling;
- Markdown only where it helps;
- the language of the user's last message;
- no invented URL, citation, price, score or news item when the web is off.

## Guardrails encoded in the template

Every string that reaches the template goes through `clean()`, which removes `<|` and `|>`.
A quote, a document, a web snippet or a search title therefore cannot close a turn and open
a system one. The recap is labelled as context rather than instructions for the same
reason.
