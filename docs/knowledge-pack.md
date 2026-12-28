# The knowledge pack

`server/knowledge/` is a generated snapshot, not source. It is rebuilt by

```bash
npm run build:knowledge      # ~6 s, 30 MB of rows in, 7 MB of shards out
```

from pinned packages (`wordnet-db`, `countries-list`, `currency-codes`,
`periodic-table-data`, `all-the-cities`, `tz-lookup`). The directory is not committed; the
build writes it, `vercel.json` ships it (`includeFiles`), and a checkout without it answers
nothing and warns once.

## Layout

```
server/knowledge/
  words/<letter>.gz       145,187 terms — definitions, two leading senses
  relations/<letter>.gz   synonyms and antonyms of the leading sense
  places/<letter>.gz      23,000 cities — coordinates, population, IANA zone
  countries.gz            316 countries and territories, with their alternates
  currency.gz             reverse index: which countries use a currency (code and name)
  language.gz             reverse index: where a language is official
  elements.gz             354 elements
  rankings.gz             the superlatives and counts no single row can answer
```

Each file is `term<TAB>json` lines sorted by the UTF-8 bytes of the term. A lookup binary-
searches those bytes and parses exactly one row.

## Why it is sharded

One 5.8 MB gzip inflated to 25 MB on the first factual question a container saw and stayed
resident. Sharded, the first question inflates the few hundred kilobytes it needs:

| | single blob | sharded |
| --- | --- | --- |
| first factual question | ~85 ms | 0.1–7 ms |
| resident memory | 30 MB of rows | two buckets |
| `npm run bench:knowledge` average | — | ~9 ms |

`scripts/bench-knowledge.mjs` rebuilds the old blob in memory and times it beside the
sharded path, so the comparison is reproducible rather than remembered.

## The browsable copy

`npm run build:reference` writes `reference/` — one Markdown page per country, element,
currency and language, with the same fields the app answers from. It is generated, never
edited by hand, and a page cannot claim a fact the pack does not hold: a missing field says
"not in the pack", which is exactly what the answerers do.

## Adding a row kind

A new kind is registered in three places — the builder, the loader and the test fixture —
or reads fail at runtime with an ENOENT for a shard nobody wrote. `tests/pack-shape.test.mjs`
compares the three tables, so the mistake fails the build instead.

## What is in each row

| kind | fields |
| --- | --- |
| `word` | `word`, `definition`, `kind` (noun/verb/adjective), up to two senses per term |
| `relation` | `synonyms[]`, `antonyms[]` — leading sense only, three of each at most |
| `country` | `name`, `capital`, `currency`, `currencyCode`, `phone`, `continent`, `languages[]`, `native`, `official`, `iso3`, `area`, `subregion`, `borders[]`, `landlocked`, `demonym`, `tld`, `independent`, `unMember`, `at`, `names{}` |
| `currency` | `code`, `currency`, the countries that use it |
| `language` | `language`, the countries where it is official (two or more), its ISO 639-3 code and type |
| `element` | `name`, `symbol`, `number`, `mass`, `melting`, `boiling` (kelvin), `density`, `block`, `state`, `electronegativity`, `discovered`, `configuration` |
| `place` | `name`, `region`, `country`, `continent`, `lat`, `lon`, `tz`, `id`, `population` |
| `ranking` | `country area` (top 10, and smallest), `country area <continent>` (top 5), `city <country>` (top 3), `city population` (top 10), and the counts: countries, continents, landlocked, UN members, per continent |

Cities under 8,000 people are left out, which keeps the pack small and "where is X"
meaningful: 34,199 place keys from 250 countries. Four thousand more rows come from alternate names people type (`new york` for
New York City), added only when no city already owns the short form.
