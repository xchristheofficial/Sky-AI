# Reference

Every page here is generated from the same packed snapshot the app answers from, by
`npm run build:reference` — never edited by hand. If a field is missing from a page, the
app does not know it either, and the question goes to the language model instead.

[rankings.md](rankings.md) holds the tables that belong to no single entity: largest and
smallest countries by area, the most populous cities, and the counts.

[airports.md](airports.md) lists every airport with an IATA code, grouped by country.
[timezones.md](timezones.md) lists the zones each country keeps, with its standard offset.

| group | pages |
| --- | --- |
| [countries](countries/) | 247 |
| [elements](elements/) | 118 |
| [currencies](currencies/) | 151 |
| [languages](languages/) | 40 |
| [cities](cities/) | 2157 |
| [states](states/) | 50 |
| [airports.md](airports.md) | 1 table, 5,614 airports |
| [timezones.md](timezones.md) | 1 table, 247 countries |

The source of every fact, with its licence, is in [data-sources](../docs/data-sources.md).
