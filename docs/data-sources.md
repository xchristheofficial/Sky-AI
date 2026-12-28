# Data sources

Every fact Sky answers without the model traces to one of these. Versions are pinned in
`package.json`; the full attribution text ships as `public/knowledge-credits.txt`.

| source | package | licence | gives |
| --- | --- | --- | --- |
| WordNet 3.1 | `wordnet-db` | Princeton WordNet licence | definitions, synonyms, antonyms |
| Countries | `countries-list` | MIT (data: public domain) | capitals, currencies, calling codes, official languages, continents, alternate names |
| ISO 4217 | `currency-codes` | MIT | currency codes and names |
| PubChem periodic table | `periodic-table-data` | public domain | every element property in the pack |
| GeoNames | `all-the-cities` | CC BY 4.0 (data: CC BY) | city names, coordinates, populations |
| IANA time zones | `tz-lookup` | CC0 | the zone for a coordinate |
| Open English WordNet | `wordnet-db` (open build) | CC BY 4.0 | the "Open English WordNet" label on newer senses |

## What Sky never sends anywhere

The pack is local. Answering a question makes no network call: no search provider, no
embedding service, no model. Searches happen only when the person turns Search on, and then
only the query is sent — never the attached documents, the chat history or the custom
instructions (`searchQuery` in `src/lib/assistant.ts`).

## What is deliberately absent

- No population or area for a **country**: the sources in the pack hold neither, and a
  number derived from a city would be wrong. "population of Kenya" is silent.
- No authorship, no dates of historical events, no prices, no sports results. Those are the
  model's job, with the web when it is on.
