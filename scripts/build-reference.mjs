#!/usr/bin/env node
/**
 * Writes a browsable reference from the pack: one Markdown page per country, element,
 * currency and language. The pages are generated, never edited by hand, and carry exactly
 * the fields Sky answers from — so a page is also a readable statement of what the app
 * knows and, by omission, what it does not.
 *
 *   npm run build:reference      # after npm run build:knowledge
 *
 * Output: reference/{countries,elements,currencies,languages}/*.md, plus an index.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const root = process.cwd();
const pack = join(root, 'server', 'knowledge');
const out = join(root, 'reference');

if (!existsSync(join(pack, 'countries.gz'))) {
  console.error('No pack found. Run `npm run build:knowledge` first.');
  process.exit(1);
}

const rows = file => gunzipSync(readFileSync(join(pack, file))).toString('utf8').trim().split('\n').map(line => {
  const at = line.indexOf('\t');
  return [line.slice(0, at), JSON.parse(line.slice(at + 1))];
});

const slug = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const commas = n => String(n).replace(/\B(?=(?:\d{3})+(?!\d))/g, ',');
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;
const celsius = kelvin => Math.round(kelvin - 273.15);
const list = items => new Intl.ListFormat('en', { type: 'conjunction' }).format(items);

const section = (title, body) => `${title}\n\n${body}\n\n`;

function countryPage(record) {
  const facts = [
    `- **Capital:** ${record.capital ?? '_not in the pack_'}`,
    `- **Continent:** ${record.continent ?? '_not in the pack_'}`,
    `- **Currency:** ${record.currency ?? '_not in the pack_'}${record.currencyCode ? ` (${record.currencyCode})` : ''}`,
    `- **Calling code:** ${record.phone ? `+${record.phone}` : '_not in the pack_'}`,
    `- **Official languages:** ${record.languages?.length ? list(record.languages) : '_not in the pack_'}`,
    `- **ISO country code:** ${record.code ?? '_not in the pack_'}`,
    record.official && record.official !== record.name.replace(/^the /, '') ? `- **Official name:** ${record.official}` : '',
    record.area ? `- **Area:** ${commas(record.area)} km²` : '',
    record.borders ? `- **Land borders:** ${record.borders.length ? list(record.borders) : '_none — an island_'}` : '',
    record.demonym ? `- **Demonym:** ${record.demonym}` : '',
    record.subregion ? `- **Subregion:** ${record.subregion}` : '',
    typeof record.landlocked === 'boolean' ? `- **Landlocked:** ${record.landlocked ? 'yes' : 'no'}` : '',
    record.tld ? `- **Internet domain:** ${record.tld}` : '',
  ].filter(Boolean).join('\n');
  const ask = [
    record.capital ? `- \`What is the capital of ${record.name}?\`` : '',
    record.area ? `- \`What is the area of ${record.name}?\`` : '',
    record.borders ? `- \`What countries border ${record.name}?\`` : '',
    record.demonym ? `- \`What is a person from ${record.name} called?\`` : '',
    record.currency ? `- \`What is the currency of ${record.name}?\`` : '',
    record.phone ? `- \`What is the calling code for ${record.name}?\`` : '',
    record.languages?.length ? `- \`What languages are spoken in ${record.name}?\`` : '',
    `- \`What time is it in ${record.name}?\` (answered with the capital's clock)`,
  ].filter(Boolean).join('\n');
  return `# ${record.name}\n\n${section('Facts', facts)}${section('Questions this page answers', ask)}_Source: countries-list. See [data-sources](../data-sources.md)._\n`;
}

function elementPage(record) {
  const facts = [
    `- **Symbol:** ${record.symbol}`,
    `- **Atomic number:** ${record.number}`,
    record.mass ? `- **Atomic mass:** ${round(record.mass, 3)} u` : '',
    record.melting ? `- **Melting point:** ${commas(celsius(record.melting))} °C (${commas(record.melting)} K)` : '',
    record.boiling ? `- **Boiling point:** ${commas(celsius(record.boiling))} °C (${commas(record.boiling)} K)` : '',
    record.density ? `- **Density:** ${round(record.density, 3)} g/cm³` : '',
    record.block ? `- **Group:** ${record.block}` : '',
    record.state ? `- **State at room temperature:** ${record.state}` : '',
    record.electronegativity ? `- **Electronegativity:** ${record.electronegativity} (Pauling)` : '',
    record.oxidation ? `- **Oxidation states:** ${record.oxidation}` : '',
    record.discovered ? `- **Discovered:** ${record.discovered}` : '',
    record.configuration ? `- **Electron configuration:** ${record.configuration}` : '',
  ].filter(Boolean).join('\n');
  const ask = [
    `- \`What is the atomic mass of ${record.name.toLowerCase()}?\``,
    record.melting ? `- \`What is the melting point of ${record.name.toLowerCase()}?\`` : '',
    record.boiling ? `- \`What is the boiling point of ${record.name.toLowerCase()}?\`` : '',
    record.density ? `- \`What is the density of ${record.name.toLowerCase()}?\`` : '',
    `- \`What is the chemical symbol for ${record.name.toLowerCase()}?\``,
    record.configuration ? `- \`What is the electron configuration of ${record.name.toLowerCase()}?\`` : '',
  ].filter(Boolean).join('\n');
  return `# ${record.name} (${record.symbol})\n\n${section('Facts', facts)}${section('Questions this page answers', ask)}_Source: PubChem periodic table. See [data-sources](../data-sources.md)._\n`;
}

function currencyPage(record) {
  const countries = record.countries.map(name => `- ${name}`).join('\n');
  return `# ${record.currency} (${record.code})\n\n${section('Used in', countries)}_Source: countries-list and currency-codes. Ask \`Which countries use the ${record.currency}?\`._\n`;
}

function languagePage(record) {
  const countries = record.countries.map(name => `- ${name}`).join('\n');
  return `# ${record.language}\n\n${section('Official in', countries)}_Source: countries-list. Ask \`Which countries speak ${record.language}?\`._\n`;
}

// A page per city only pays for itself where people ask about the city: the top 2,000 by
// population. Every city in the pack is still answerable — this is a reading aid, not an
// index the app uses.
const CITY_FLOOR = 200000;

function cityPage(place, others) {
  const [lon, lat] = [place.lon, place.lat];
  const facts = [
    `- **Population:** ${commas(place.population)} (city proper, GeoNames)`,
    place.region ? `- **Region:** ${place.region}` : '',
    `- **Country:** ${place.country}`,
    `- **Coordinates:** ${Math.abs(lat)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon)}° ${lon < 0 ? 'W' : 'E'}`,
    place.tz ? `- **Time zone:** ${place.tz} (${offsetOf(place.tz)})` : '',
    place.continent ? `- **Continent:** ${place.continent}` : '',
  ].filter(Boolean).join('\n');
  const also = others?.length
    ? `Other places called ${place.name}: ${list(others.map(other => [other.region, other.country].filter(Boolean).join(', ')))}.\n\n`
    : '';
  const ask = [
    `- \`Where is ${place.name}?\``,
    `- \`What is the population of ${place.name}?\``,
    `- \`What time is it in ${place.name}?\``,
    `- \`What time zone is ${place.name} on?\``,
  ].join('\n');
  return `# ${place.name}, ${place.country}\n\n${section('Facts', facts)}${also}${section('Questions this page answers', ask)}_Source: GeoNames${place.id ? `, [${place.id}](https://www.geonames.org/${place.id}/)` : ''}. See [data-sources](../docs/data-sources.md).\n`;
}

const offsetOf = zone => {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
};

const groups = {
  countries: { rows: rows('countries.gz'), page: countryPage, name: record => record.name },
  elements: { rows: rows('elements.gz'), page: elementPage, name: record => record.name },
  currencies: { rows: rows('currency.gz'), page: currencyPage, name: record => record.currency },
  languages: { rows: rows('language.gz'), page: languagePage, name: record => record.language },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const counts = {};

// Cities come from the letter-split place shards, one page per name that clears the floor.
const cities = (() => {
  const places = join(pack, 'places');
  const pages = [];
  for (const file of readdirSync(places)) {
    for (const [, found] of rows(join('places', file))) {
      const [place, ...others] = found;
      if (!place?.population || place.population < CITY_FLOOR) continue;
      pages.push({ place, others });
    }
  }
  return pages;
})();
for (const [group, { rows: list, page, name: nameOf }] of Object.entries(groups)) {
  // A country has alternates and a currency is indexed by code and by name; write one page
  // per distinct entity, named after the entity and not after one of its fields.
  const seen = new Set();
  let written = 0;
  mkdirSync(join(out, group), { recursive: true });
  for (const [, record] of list) {
    const name = nameOf(record);
    if (!name || seen.has(slug(name))) continue;
    seen.add(slug(name));
    writeFileSync(join(out, group, `${slug(name)}.md`), page(record));
    written++;
  }
  counts[group] = written;
}

mkdirSync(join(out, 'cities'), { recursive: true });
const seenCities = new Set();
let cityFiles = 0;
for (const { place, others } of cities) {
  const name = `${slug(place.name)}-${slug(place.country)}`;
  if (seenCities.has(name)) continue;
  seenCities.add(name);
  writeFileSync(join(out, 'cities', `${name}.md`), cityPage(place, others));
  cityFiles++;
}
counts.cities = cityFiles;

// The fifty states get a page each, like a country: they answer the same shapes.
mkdirSync(join(out, 'states'), { recursive: true });
const seenStates = new Set();
let stateFiles = 0;
for (const [, record] of rows('states.gz')) {
  if (!record?.abbr || seenStates.has(record.abbr)) continue;
  seenStates.add(record.abbr);
  writeFileSync(join(out, 'states', `${slug(record.name)}.md`), `# ${record.name}

| field | value |
| --- | --- |
| State | ${record.name} |
| Capital | ${record.capital ?? '_not in the pack_'} |
| Two-letter code | ${record.abbr} |
| Country | ${record.country ?? 'the United States'} |

## Questions it answers

- \`What is the capital of ${record.name}?\`
- \`What is the abbreviation for ${record.name}?\`
- \`What does ${record.abbr} stand for?\`
- \`Which state is ${record.capital} the capital of?\`

_Generated from the pack. Rebuild with \`npm run build:reference\`._
`);
  stateFiles++;
}
counts.states = stateFiles;

// Airports are too many to give each one a page, and too useful to leave out: one table per
// country, every airport with an IATA code in it, which is the same set the answers use.
const airportsByCountry = new Map();
for (const file of readdirSync(join(pack, 'airports'))) {
  for (const [, record] of rows(join('airports', file))) {
    if (!record?.iata || !record.name || !record.country) continue;
    const list = airportsByCountry.get(record.country) ?? new Map();
    list.set(record.iata, record);
    airportsByCountry.set(record.country, list);
  }
}
const airportCount = [...airportsByCountry.values()].reduce((sum, list) => sum + list.size, 0);
writeFileSync(join(out, 'airports.md'), `# Airports

Every airport in the pack that has an IATA code — ${commas(airportCount)} of them, in
${commas(airportsByCountry.size)} countries — grouped by country. The app answers \`What is the
airport code for Mombasa?\`, \`Which airport is LHR?\` and \`How many airports in Kenya?\` from
this same set.

${[...airportsByCountry].sort((a, b) => a[0].localeCompare(b[0])).map(([country, list]) => `## ${country}\n\n| code | airport | city |\n| --- | --- | --- |\n${[...list.values()].sort((a, b) => a.city.localeCompare(b.city) || a.iata.localeCompare(b.iata)).map(airport => `| **${airport.iata}** | ${airport.name} | ${airport.city || '—'} |`).join('\n')}\n`).join('\n')}

_Generated from the pack. Rebuild with \`npm run build:reference\`._
`);

// Zones: which country keeps which, and which countries keep a zone, with the standard offset.
const zoneRows = rows('timezones.gz');
// One row per country, not per name it answers to: the shard keys a country by every alias.
const byCountryCode = new Map();
for (const [, record] of zoneRows) {
  if (!record?.zones || byCountryCode.has(record.code)) continue;
  byCountryCode.set(record.code, record);
}
const countryZones = [...byCountryCode.values()].sort((a, b) => a.country.localeCompare(b.country));
const zoneOffsets = new Map(zoneRows.filter(([, record]) => record?.zone && Number.isFinite(record.utc)).map(([term, record]) => [record.zone, record]));
const readOffset = minutes => {
  const sign = minutes < 0 ? '−' : '+';
  const size = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(size / 60)).padStart(2, '0')}:${String(size % 60).padStart(2, '0')}`;
};
writeFileSync(join(out, 'timezones.md'), `# Time zones

Which zones a country keeps, from the same rows \`What time zone is Kenya in?\` reads. An
offset here is the **standard** offset the dataset carries; the current local time is computed
from the clock, never stored.

| country | zones |
| --- | --- |
${countryZones.map(record => `| ${record.country} | ${record.zones.map(zone => zone + (zoneOffsets.get(zone) ? ` (${readOffset(zoneOffsets.get(zone).utc)})` : '')).join(', ')} |`).join('\n')}

_Generated from the pack. Rebuild with \`npm run build:reference\`._
`);

// A single page for the rankings: the tables no entity page can hold, because they are
// about the whole set rather than about one name.
const rankingRows = rows('rankings.gz');
const pick = key => rankingRows.find(([term]) => term === key)?.[1];
const area = pick('country area');
const smallest = pick('country area smallest');
const populous = pick('city population');
const totals = pick('country count');
const landlocked = pick('country landlocked');
const table = (title, list, field, unit) => list?.length
  ? `### ${title}\n\n| # | name | ${unit} |\n| --- | --- | --- |\n${list.map((entry, at) => `| ${at + 1} | ${entry.name.replace(/^the /, '')} | ${commas(entry[field])} |`).join('\n')}\n`
  : '';

if (totals) {
  writeFileSync(join(out, 'rankings.md'), `# Rankings and counts

The questions that have no name to look up: the pack carries the answers precomputed, so they
are answered by the same binary search as a capital.

${totals ? `- **Countries:** ${commas(totals.count)} across ${totals.continents} continents\n` : ''}${landlocked ? `- **Landlocked:** ${landlocked.count}\n` : ''}
${table('Largest by area', area?.list, 'area', 'km²')}
${table('Smallest by area', smallest?.list, 'area', 'km²')}
${table('Most populous cities', populous?.list, 'population', 'people')}
_Generated from the pack. Rebuild with \`npm run build:reference\`._
`);
}

const index = `# Reference

Every page here is generated from the same packed snapshot the app answers from, by
\`npm run build:reference\` — never edited by hand. If a field is missing from a page, the
app does not know it either, and the question goes to the language model instead.

[rankings.md](rankings.md) holds the tables that belong to no single entity: largest and
smallest countries by area, the most populous cities, and the counts.

[airports.md](airports.md) lists every airport with an IATA code, grouped by country.
[timezones.md](timezones.md) lists the zones each country keeps, with its standard offset.

| group | pages |
| --- | --- |
${Object.entries(counts).map(([group, count]) => `| [${group}](${group}/) | ${count} |`).join('\n')}
| [airports.md](airports.md) | 1 table, ${commas(airportCount)} airports |
| [timezones.md](timezones.md) | 1 table, ${commas(byCountryCode.size)} countries |

The source of every fact, with its licence, is in [data-sources](../docs/data-sources.md).
`;
writeFileSync(join(out, 'README.md'), index);

console.log(`reference/ ${Object.entries(counts).map(([group, count]) => `${group} ${count}`).join(' · ')}`);
