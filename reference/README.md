# Reference

Every page here is generated from the same packed snapshot the app answers from, by
`npm run build:reference` — never edited by hand. If a field is missing from a page, the
app does not know it either, and the question goes to the language model instead.

| group | pages |
| --- | --- |
| [countries](countries/) | 247 |
| [elements](elements/) | 118 |
| [currencies](currencies/) | 151 |
| [languages](languages/) | 40 |
| [cities](cities/) | 2157 |

Cities appear when they clear 200,000 people — the ones people actually ask about. Every
city in the pack is still answerable; this directory is a reading aid, not an index the app
consults.

The source of every fact, with its licence, is in [data-sources](../docs/data-sources.md).
