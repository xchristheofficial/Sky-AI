#!/usr/bin/env node
/**
 * Builds the reference snapshot api/response.js consults before the language model is
 * asked anything.
 *
 *   npm run build:knowledge
 *
 * The pack is sharded rather than a single blob: countries and elements are one small
 * file each, and words and places are split by first letter. A serverless cold start
 * therefore inflates the couple of hundred kilobytes a question needs instead of all
 * 26 MB — see scripts/bench-knowledge.mjs.
 *
 * Rows are `term<TAB>JSON` sorted by UTF-8 term bytes, which is what lets
 * server/knowledge.js binary-search a shard without parsing it.
 * Sources and licences: public/knowledge-credits.txt.
 *
 * The output is deliberately reproducible: same inputs, same bytes (keys
 * sorted with Buffer.compare, gzip written without a timestamp), so a rebuild
 * only changes the file when the source data changes.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, statSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'server', 'knowledge');
const require = createRequire(import.meta.url);

// Imported, not copied: the runtime folds a question with this exact function, so a key can
// never disagree with what a user can type.
const { normalize } = await import('../server/text/normalize.js');

const rows = new Map();
function put(type, term, value) {
  const key = normalize(term);
  if (!key || key.length > 80) return;
  rows.set(`${type}:${key}`, value);
}

/* ---------------------------------------------------------------- WordNet -- */

const DICT = join(dirname(require.resolve('wordnet-db/package.json')), 'dict');
const FILES = [['data.noun', 'noun'], ['data.verb', 'verb'], ['data.adj', 'adjective'], ['data.adv', 'adverb']];

// WordNet numbers senses by how often they are used; its data files are not
// stored in that order. Read the numbers so "love" answers with affection
// rather than with its last-listed sense.
const RANK = new Map();
for (const line of readFileSync(join(DICT, 'index.sense'), 'utf8').split('\n')) {
  const fields = line.trim().split(' ');
  if (fields.length < 3) continue;
  const [id, offset, sense] = fields;
  if (!id.includes('%') || !Number.isFinite(Number(sense))) continue;
  RANK.set(`${id.slice(0, id.indexOf('%'))}@${offset}`, Number(sense));
}

// A definition is the gloss minus its quoted example sentences. Domain markers
// like "(botany)" are kept: they help the model pick the right sense.
function definition(gloss) {
  let text = gloss.split(/;\s*"/)[0].replace(/\s+/g, ' ').replace(/[.;:,]+$/, '').trim();
  if (text.length > 220) text = text.slice(0, 220).replace(/\s+\S*$/, '') + '…';
  return text;
}

function synsets(file) {
  const list = [];
  for (const line of readFileSync(join(DICT, file), 'utf8').split('\n')) {
    const bar = line.indexOf('| ');
    if (bar < 0) continue;
    const meta = line.slice(0, bar).trim().split(/\s+/);
    const count = parseInt(meta[3], 16);
    if (!Number.isFinite(count) || count < 1) continue;
    const words = [];
    for (let i = 0; i < count; i++) words.push(meta[4 + i * 2]);
    const pointers = parseInt(meta[4 + count * 2], 10);
    const parents = [];
    const opposites = [];
    let at = 5 + count * 2;
    for (let i = 0; i < pointers && Number.isFinite(pointers); i++, at += 4) {
      // '@' is a hypernym, '@i' an instance hypernym: both are "is a kind of".
      if (meta[at] === '@' || meta[at] === '@i') parents.push(meta[at + 1]);
      // '!' is an antonym: the target synset holds the opposite words.
      if (meta[at] === '!') opposites.push(meta[at + 1]);
    }
    list.push({ offset: meta[0], words, parents, opposites, gloss: definition(line.slice(bar + 2)) });
  }
  return list;
}

// "who is a blacksmith?" is only worth answering from a definition when the
// word really names a person, so walk the hypernym chain a few levels.
const PERSON = new Set(['person', 'someone', 'somebody', 'individual', 'human', 'human being', 'adult', 'male', 'female', 'child', 'worker', 'professional', 'creator', 'artist', 'writer']);
function personFinder(list) {
  const byOffset = new Map(list.map(item => [item.offset, item]));
  const seen = new Map();
  return offset => {
    if (seen.has(offset)) return seen.get(offset);
    const visited = new Set([offset]);
    let frontier = [offset];
    let found = false;
    for (let depth = 0; depth < 6 && !found && frontier.length; depth++) {
      const next = [];
      for (const id of frontier) {
        const node = byOffset.get(id);
        if (!node) continue;
        if (depth && node.words.some(word => PERSON.has(word.replace(/_/g, ' ')))) { found = true; break; }
        for (const parent of node.parents) if (!visited.has(parent)) { visited.add(parent); next.push(parent); }
      }
      frontier = next;
    }
    seen.set(offset, found);
    return found;
  };
}

const words = new Map();
function addWord(lemma, gloss, kind, offset, relations = {}) {
  const display = lemma.replace(/_/g, ' ').trim();
  if (display.length < 2 || display.length > 40 || display.split(' ').length > 3 || !/[a-z]/i.test(display)) return;
  const key = normalize(display);
  if (!key) return;
  const entries = words.get(key) ?? [];
  // Two senses are enough to disambiguate "bank" or "light" without bloating
  // the pack; the model writes its own answer from the note it is given.
  if (entries.some(entry => entry.definition === gloss)) return;
  entries.push({ word: display, definition: gloss, kind, rank: RANK.get(`${lemma}@${offset}`) ?? 99, relations });
  words.set(key, entries);
}

// Synonyms are the other lemmas of the same synset; antonyms are the lemmas of the
// synset a '!' pointer targets. Both are cheap to resolve once every synset in a file
// is known, and both are capped so the pack stays small.
const tidy = word => word.replace(/_/g, ' ').trim();

for (const [file, kind] of FILES) {
  const list = synsets(file);
  const byOffset = new Map(list.map(item => [item.offset, item]));
  const isPerson = kind === 'noun' ? personFinder(list) : () => false;
  for (const synset of list) {
    const type = isPerson(synset.offset) ? 'person' : kind;
    const opposites = synset.opposites
      .flatMap(offset => byOffset.get(offset)?.words ?? [])
      .map(tidy)
      .filter(word => !synset.words.includes(word.replace(/ /g, '_')));
    for (const lemma of synset.words) {
      const self = tidy(lemma);
      const synonyms = synset.words.map(tidy).filter(word => word !== self && word.length <= 24);
      const antonyms = opposites.filter(word => word !== self && word.length <= 24);
      addWord(lemma, synset.gloss, type, synset.offset, {
        synonyms: [...new Set(synonyms)].slice(0, 3),
        antonyms: [...new Set(antonyms)].slice(0, 3),
      });
    }
  }
}

for (const [term, unsorted] of words) {
  // Two senses are enough to disambiguate "bank" or "light" without bloating
  // the pack; the model writes its own answer from the note it is given.
  const entries = unsorted.sort((a, b) => a.rank - b.rank).slice(0, 2).map(({ word, definition, kind }) => ({ word, definition, kind }));
  // Relations live in their own shard: a definition question should not pay for them,
  // and "the opposite of hot" means the adjective, so only the leading sense is used.
  const leading = unsorted.sort((a, b) => a.rank - b.rank)[0]?.relations;
  if (!entries.length) continue;
  if (leading?.synonyms?.length || leading?.antonyms?.length) {
    rows.set(`relation:${term}`, {
      ...(leading.synonyms?.length ? { synonyms: leading.synonyms } : {}),
      ...(leading.antonyms?.length ? { antonyms: leading.antonyms } : {}),
    });
  }
  if (entries.length && entries.every(entry => entry.definition.length >= 6)) rows.set(`word:${term}`, entries);
}

/* -------------------------------------------------------------- Countries -- */

const { countries, continents, languages } = await import('countries-list');
const currency = require('currency-codes');
// The sign people recognise before the name: ¥ before yen, KSh before shilling.
const SYMBOLS = require('currency-symbol-map').currencySymbolMap;
// Cross-checks and the fields countries-list does not carry: area, borders, region and
// subregion, demonyms, the official name, and the country's name in other languages.
const world = require('world-countries');
const codes = require('iso-639-3');
// ISO 639-3 names carry a qualifier — "Swahili (macrolanguage)" — which is not what a
// person types, so the map is keyed by the name without it.
const plain = entry => (entry.name ?? '').replace(/\s*\([^)]*\)\s*$/, '').trim();
const LANGUAGE_NAME = new Map(codes.iso6393.map(entry => [entry.iso6393, plain(entry)]));
const WORLD = new Map(world.map(entry => [entry.cca2, entry]));
// Borders are ISO 3166-1 alpha-3; the country records are alpha-2.
const WORLD3 = new Map(world.map(entry => [entry.cca3, entry]));
const TAKES_THE = new Set(['United States', 'United Kingdom', 'Netherlands', 'Philippines', 'United Arab Emirates', 'Bahamas', 'Gambia', 'Democratic Republic of the Congo', 'Republic of the Congo', 'Dominican Republic', 'Maldives', 'Seychelles', 'Central African Republic', 'Vatican City']);

// Countries list their official currency first. The codes after it are fund and
// complementary units (USN, CHE/CHW, CLF, MXV…), which are not what a person means
// by "what currency does Switzerland use".
function money(codes) {
  for (const code of codes ?? []) {
    const found = currency.code(code);
    if (!found || /\((?:next|same) day\)/i.test(found.currency)) continue;
    return found.currency;
  }
}

// What world-countries adds: the physical and political facts countries-list leaves out.
// Population is deliberately absent — the source does not carry it and a guess would be
// worse than silence, which is the rule the answerers follow too.
function profile(entry) {
  const out = {};
  if (entry.name?.official && entry.name.official !== entry.name.common) out.official = entry.name.official;
  if (entry.cca3) out.iso3 = entry.cca3;
  if (entry.area) out.area = Math.round(entry.area * 10) / 10;
  if (entry.subregion) out.subregion = entry.subregion;
  // An empty list is a fact (an island), not a missing field, so it is kept.
  if (Array.isArray(entry.borders)) out.borders = entry.borders.map(code => WORLD3.get(code)?.name?.common ?? code).sort();
  if (typeof entry.landlocked === 'boolean') out.landlocked = entry.landlocked;
  if (entry.demonyms?.eng?.m) out.demonym = entry.demonyms.eng.m;
  if (entry.tld?.length) out.tld = entry.tld[0];
  if (typeof entry.independent === 'boolean') out.independent = entry.independent;
  if (typeof entry.unMember === 'boolean') out.unMember = entry.unMember;
  if (entry.latlng?.length === 2) out.at = [Math.round(entry.latlng[0] * 100) / 100, Math.round(entry.latlng[1] * 100) / 100];
  // The country's name in other languages, keyed by the language's English name so the
  // question "what is Kenya called in French" can be answered without a second lookup.
  const names = {};
  for (const [tag, translation] of Object.entries(entry.translations ?? {})) {
    const spoken = LANGUAGE_NAME.get(tag);
    if (spoken && translation.common) names[spoken] = translation.common;
  }
  if (Object.keys(names).length) out.names = names;
  return out;
}

const byCurrency = new Map();
const byLanguage = new Map();
const summary = new Map();
for (const [code, country] of Object.entries(countries)) {
  if (!country.name || !country.capital) continue;
  const name = TAKES_THE.has(country.name) ? `the ${country.name}` : country.name;
  const spoken = (country.languages ?? []).map(tag => languages[tag]?.name ?? tag).filter(Boolean);
  const extra = WORLD.get(code) ?? {};
  const value = {
    name,
    code,
    capital: country.capital,
    currency: money(country.currency),
    currencyCode: country.currency?.find(code => currency.code(code)) ?? '',
    continent: continents[country.continent],
    native: country.native && country.native !== country.name ? country.native : '',
    phone: (country.phone ?? [])[0] ? String(country.phone[0]) : '',
    languages: spoken,
    ...profile(extra),
  };
  for (const term of [country.name, ...(country.alias ?? []), ...(extra.altSpellings ?? [])]) put('country', term, value);
  summary.set(value.name, { name: value.name, area: value.area ?? 0, continent: value.continent ?? '', landlocked: value.landlocked, unMember: value.unMember });

  // Reverse indexes: "which countries use the euro", "which countries speak French".
  if (value.currencyCode) {
    const entry = byCurrency.get(value.currencyCode) ?? { code: value.currencyCode, currency: value.currency, countries: [] };
    entry.countries.push(name);
    byCurrency.set(value.currencyCode, entry);
  }
  for (const language of spoken) {
    const list = byLanguage.get(normalize(language)) ?? { language, countries: [] };
    list.countries.push(name);
    byLanguage.set(normalize(language), list);
  }
}
for (const [code, entry] of byCurrency) {
  const record = { code: entry.code, currency: entry.currency, symbol: SYMBOLS[entry.code] ?? '', countries: entry.countries.sort() };
  rows.set(`currency:${normalize(code)}`, record);
  // People name a currency far more often than they quote its code.
  if (entry.currency) rows.set(`currency:${normalize(entry.currency)}`, record);
}
const LANGUAGE_CODE = new Map(codes.iso6393.map(entry => [normalize(plain(entry)), entry]));
for (const [term, entry] of byLanguage) {
  if (entry.countries.length < 2) continue;
  const code = LANGUAGE_CODE.get(term);
  rows.set(`language:${term}`, {
    language: entry.language,
    countries: entry.countries.sort(),
    ...(code?.iso6393 ? { code: code.iso6393 } : {}),
    ...(code?.iso6391 ? { iso1: code.iso6391 } : {}),
    ...(code?.type ? { type: code.type } : {}),
  });
}

/* ----------------------------------------------------------------- Places -- */

// GeoNames records via all-the-cities: name, coordinates, population and the
// geoname id used for the source link. Cities under 15 000 people are left out,
// which keeps the pack small and keeps "where is X" answers meaningful.
const cities = require('all-the-cities');
const tzlookup = require('tz-lookup');

// IANA zone per city, so "what time is it in Tokyo" needs no network call and no
// model. Boundary data is CC0; see public/knowledge-credits.txt.
function zone(lat, lon) {
  try {
    return tzlookup(lat, lon);
  } catch {
    return '';
  }
}
const REGIONS = {
  US: { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico' },
  CA: { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon' },
  AU: { ACT: 'Australian Capital Territory', NSW: 'New South Wales', NT: 'Northern Territory', QLD: 'Queensland', SA: 'South Australia', TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia' },
};

const places = new Map();
const citiesIn = new Map();
for (const city of cities) {
  // A thousand people, not eight: the gazetteer is the pack's widest source of named places,
  // and "where is Kisumu" should not depend on the city being large. It is split by first
  // letter, so the extra breadth costs a shard nobody asks for, not a cold start.
  if (!(city.population >= 1000) || !Array.isArray(city.loc?.coordinates)) continue;
  const country = countries[city.country];
  const key = normalize(city.name ?? '');
  if (!country || !key) continue;
  const [lon, lat] = city.loc.coordinates;
  const list = places.get(key) ?? [];
  list.push({
    name: city.name,
    region: REGIONS[city.country]?.[city.adminCode] ?? '',
    country: country.name,
    continent: continents[country.continent],
    lat: Math.round(lat * 100) / 100,
    lon: Math.round(lon * 100) / 100,
    tz: zone(lat, lon),
    id: city.cityId,
    population: city.population,
  });
  places.set(key, list);
  const local = citiesIn.get(country.name) ?? [];
  local.push({ name: city.name, population: city.population, region: REGIONS[city.country]?.[city.adminCode] ?? '' });
  citiesIn.set(country.name, local);
}
for (const [term, list] of places) {
  // Biggest first, four at most: enough to offer "did you mean" without noise.
  rows.set(`place:${term}`, list.sort((a, b) => b.population - a.population).slice(0, 4));
}
// A place whose own name opens with an article is still asked for without it: "where is The
// Boldons" and "where is Boldons" are the same village, and the question parser drops the
// article before the lookup.
for (const [term, list] of places) {
  if (!term.startsWith('the ')) continue;
  const bare = term.slice(4);
  if (bare.length < 3 || rows.has(`place:${bare}`)) continue;
  rows.set(`place:${bare}`, list.sort((a, b) => b.population - a.population).slice(0, 4));
}

// The gazetteer names a few cities longer than people do, and one of them ("New York")
// is the name of the state as well, so the short form only answers when no city already
// owns that key — "Kansas City" must not become an answer for "Kansas".
const PLACE_ALIAS = {
  'new york city': ['new york', 'nyc'],
  'washington, d.c.': ['washington dc', 'washington d c'],
  'mexico city': ['cdmx'],
  'sao paulo': ['sampa'],
};
for (const [term, aliases] of Object.entries(PLACE_ALIAS)) {
  const list = rows.get(`place:${normalize(term)}`);
  if (!list) continue;
  for (const alias of aliases) {
    const key = normalize(alias);
    if (!rows.has(`place:${key}`)) rows.set(`place:${key}`, list);
  }
}

/* --------------------------------------------------------------- Rankings -- */

// Superlatives and counts cannot be reached by a name lookup: "the largest country" has no
// term to search for. So the pack carries the answers themselves, precomputed once at build
// time — a handful of kilobytes that make the questions a binary search too.
const ranked = [...summary.values()];
const byArea = ranked.filter(entry => entry.area > 0).sort((a, b) => b.area - a.area);
const landlocked = ranked.filter(entry => entry.landlocked === true);
const unMembers = ranked.filter(entry => entry.unMember === true);
const regions = [...new Set(ranked.map(entry => entry.continent).filter(Boolean))].sort();

const top = (list, size = 5) => list.slice(0, size).map(({ name, area }) => (area ? { name, area } : { name }));
const rank = (key, value) => rows.set(`ranking:${normalize(key)}`, value);

rank('country area', { order: 'largest', kind: 'country', field: 'area', list: top(byArea, 10) });
rank('country area smallest', { order: 'smallest', kind: 'country', field: 'area', list: top([...byArea].reverse(), 10) });
rank('country count', { kind: 'country', count: ranked.length, continents: regions.length });
rank('country landlocked', { count: landlocked.length, list: top(landlocked) });
rank('country un member', { count: unMembers.length });
for (const continent of regions) {
  const inContinent = byArea.filter(entry => entry.continent === continent);
  rank(`country area ${continent}`, { order: 'largest', kind: 'country', field: 'area', continent, list: top(inContinent) });
  rank(`country count ${continent}`, { kind: 'country', count: ranked.filter(entry => entry.continent === continent).length });
}
const everyCity = [...citiesIn.entries()]
  .flatMap(([, list]) => list)
  .sort((a, b) => b.population - a.population);
rank('city population', { order: 'largest', kind: 'place', field: 'population', list: everyCity.slice(0, 10) });
for (const [country, list] of citiesIn) {
  const best = list.sort((a, b) => b.population - a.population).slice(0, 3);
  if (best.length) rows.set(`ranking:city ${normalize(country)}`, { order: 'largest', kind: 'place', country, list: best });
}
// "The biggest city in Africa" is neither a country nor a name to look up: the continent is
// the subject, so it gets a row of its own, one per continent.
// Country names come in two forms — the summary says "the United States", the place records
// say "United States" — so both keys are registered. Without this, the biggest cities of the
// United States and the United Kingdom were missing from their own continents.
const continentOf = new Map();
for (const entry of summary.values()) {
  continentOf.set(normalize(entry.name), entry.continent);
  continentOf.set(normalize(entry.name.replace(/^the /, '')), entry.continent);
}
for (const continent of regions) {
  const inContinent = [...citiesIn.entries()]
    .filter(([country]) => continentOf.get(normalize(country)) === continent)
    .flatMap(([, list]) => list)
    .sort((a, b) => b.population - a.population);
  if (inContinent.length) rank(`city population ${continent}`, { order: 'largest', kind: 'place', field: 'population', continent, list: inContinent.slice(0, 5) });
}

/* --------------------------------------------------------------- Elements -- */

const elements = require('periodic-table-data/periodicTableData.json');
for (const element of Array.isArray(elements) ? elements : Object.values(elements)) {
  if (!element?.name || !element.symbol || !element.atomicNumber) continue;
  const { name, symbol, atomicNumber, electronConfiguration, atomicMass, meltingPoint, boilingPoint, density, groupBlock, standardState, electronegativity, oxidationStates, yearDiscovered } = element;
  const value = {
    name, symbol, number: atomicNumber, configuration: electronConfiguration,
    mass: Number(atomicMass) || 0,
    melting: Number(meltingPoint) || 0,
    boiling: Number(boilingPoint) || 0,
    density: Number(density) || 0,
    block: groupBlock || '',
    state: standardState || '',
    electronegativity: Number(electronegativity) || 0,
    oxidation: oxidationStates || '',
    discovered: yearDiscovered ? String(yearDiscovered) : '',
  };
  put('element', name, value);
  put('element', symbol, value);
  put('element', String(atomicNumber), value);
}

// Every name a country answers to, collected from the country rows themselves: countries-list
// carries the short forms people type (usa, america, uk) and world-countries adds spellings.
// The newer shards below say "United States of America" where a person says "America", so they
// borrow this map rather than keeping their own list of aliases.
const aliasesByCode = new Map();
for (const [key, value] of rows) {
  if (!key.startsWith('country:') || !value?.code) continue;
  const list = aliasesByCode.get(value.code) ?? [];
  list.push(key.slice('country:'.length));
  aliasesByCode.set(value.code, list);
}
const aliasesFor = name => {
  const code = rows.get(`country:${normalize(name)}`)?.code;
  return code ? (aliasesByCode.get(code) ?? []).filter(alias => alias !== normalize(name)) : [];
};

/* --------------------------------------------------------------- Airports -- */

// 7 184 civil airports with an IATA code: the three letters on a boarding pass, the city they
// serve, and the zone they keep. A person asks for these by city, by airport name or by code,
// so all three are keys.
const airports = require('airport-data');
const airportRows = new Map();
const servedBy = new Map();
for (const airport of airports) {
  const iata = String(airport.iata ?? '').trim().toUpperCase();
  const name = String(airport.name ?? '').trim();
  const city = String(airport.city ?? '').trim();
  if (!/^[A-Z]{3}$/.test(iata) || !name) continue;
  const value = {
    name,
    city,
    country: String(airport.country ?? '').trim(),
    iata,
    icao: String(airport.icao ?? '').trim(),
    ...(Number.isFinite(airport.latitude) && Number.isFinite(airport.longitude)
      ? { at: [Math.round(airport.latitude * 100) / 100, Math.round(airport.longitude * 100) / 100] }
      : {}),
    ...(airport.tz ? { tz: String(airport.tz) } : {}),
  };
  airportRows.set(iata, value);
  put('airport', iata, value);
  put('airport', name, value);
  // The name without its type suffix: people say "Heathrow", not "London Heathrow Airport".
  const bare = name.replace(/\s+(?:International |Regional |Municipal |Domestic )?Airport$/i, '').trim();
  if (bare && bare !== name) put('airport', bare, value);
  // And the part people actually say: "Heathrow", from "London Heathrow Airport".
  const tail = city && bare.toLowerCase().startsWith(city.toLowerCase() + ' ') ? bare.slice(city.length + 1) : bare;
  if (tail && !/^(?:international|regional|municipal|domestic)$/i.test(tail)) put('airport', tail, value);
  // A city with several airports keeps them together: "airport code for London" is a list.
  const key = normalize(city);
  if (key) {
    const list = servedBy.get(key) ?? [];
    // The country travels with the airport: London, Kentucky is not London, England, and an
    // answer that lists them together is misleading even though every field is correct.
    list.push({ name, iata, country: String(airport.country ?? '').trim() });
    servedBy.set(key, list);
  }
}
// A city is keyed as a city, not as a bare word: "London" must answer with the six airports
// around London and never with London Airport in Ontario, which owns the plain name key.
for (const [city, list] of servedBy) {
  const record = { city: list[0]?.name ? city.trim() : city, airports: list.sort((a, b) => a.iata.localeCompare(b.iata)) };
  rows.set(`airport:city ${city}`, record);
}
// And per country, so "airports in Kenya" is a lookup rather than a scan. The count is of the
// airports this dataset lists — those with an IATA code — and the answer says so.
const airportsIn = new Map();
for (const airport of airportRows.values()) {
  if (!airport.country) continue;
  const list = airportsIn.get(airport.country) ?? [];
  list.push({ name: airport.name, iata: airport.iata, city: airport.city });
  airportsIn.set(airport.country, list);
}
for (const [country, list] of airportsIn) {
  const record = {
    country,
    count: list.length,
    airports: list.sort((a, b) => a.city.localeCompare(b.city) || a.iata.localeCompare(b.iata)).slice(0, 12),
  };
  rows.set(`airport:country ${normalize(country)}`, record);
  for (const alias of aliasesFor(country)) rows.set(`airport:country ${alias}`, record);
}

/* ----------------------------------------------------------- United States -- */

// The fifty states, their capitals and their two-letter codes. A parallel array is the shape
// the dataset ships in, all three alphabetical by state name, so the index is the join.
const stdlib = name => {
  const data = require(`@stdlib/datasets-${name}`);
  return typeof data === 'function' ? data() : data;
};
const stateNames = stdlib('us-states-names');
const stateCapitals = stdlib('us-states-capitals');
const stateAbbr = stdlib('us-states-abbr');
if (stateNames.length !== stateCapitals.length || stateNames.length !== stateAbbr.length)
  throw new Error('The state datasets disagree on how many states there are.');
stateNames.forEach((name, index) => {
  const value = { name, capital: stateCapitals[index], abbr: stateAbbr[index], country: 'the United States' };
  put('state', name, value);
  put('state', stateAbbr[index], value);
  // The capital is a key too, so "which state is Albany the capital of" is a lookup and not
  // a scan: it answers with the state, which is the question that was asked.
  rows.set(`state:capital ${normalize(stateCapitals[index])}`, value);
});

/* ------------------------------------------------------------- Time zones -- */

// Country → zones, and zone → the countries that keep it. Offsets are static data: a zone's
// standard offset is a fact, and the offset *right now* is computed from the clock, not read.
const zones = require('countries-and-timezones');
const everyCountry = zones.getAllCountries();
const everyZone = zones.getAllTimezones();
for (const country of Object.values(everyCountry)) {
  if (!country.timezones?.length) continue;
  const record = { country: country.name, code: country.id, zones: [...country.timezones].sort() };
  put('timezone', country.name, record);
  for (const alias of aliasesByCode.get(country.id) ?? []) rows.set(`timezone:${alias}`, record);
}
for (const zone of Object.values(everyZone)) {
  if (!zone?.name) continue;
  const offset = Number(zone.utcOffset);
  rows.set(`timezone:${normalize(zone.name)}`, {
    zone: zone.name,
    ...(zone.countries?.length ? { countries: [...zone.countries].sort() } : {}),
    ...(Number.isFinite(offset) ? { utc: offset } : {}),
  });
}

/* --------------------------------------------------------------- Spelling -- */

// Words a dictionary knows and WordNet does not gloss: plurals, inflections, the long tail.
// They are not definitions and must never be shown as one — a spelling question is the only
// thing they answer, and the letters are the word's own.
const known = require('wordlist-english').english;
const glossed = new Set([...rows.keys()].filter(key => key.startsWith('word:')).map(key => key.slice(5)));
for (const word of known) {
  if (!/^[a-z]{2,}$/.test(word)) continue;
  const key = normalize(word);
  if (!key || glossed.has(key) || rows.has(`spell:${key}`)) continue;
  rows.set(`spell:${key}`, { word });
}

/* ------------------------------------------------------------------ Write -- */

// One file per type; the two big types are split by the first byte of the term, which
// is what makes a cold start cheap: "define serendipity" inflates the s bucket, not
// every word in English.
const SHARD = { word: 'words', relation: 'relations', place: 'places', country: 'countries', element: 'elements', currency: 'currency', language: 'language', ranking: 'rankings', airport: 'airports', state: 'states', timezone: 'timezones', spell: 'spelling' };
const SPLIT = new Set(['word', 'relation', 'place', 'airport', 'spell']);
const bucket = term => (/^[a-z0-9]/.test(term) ? term[0] : '_');

const shards = new Map();
const counts = {};
for (const [key, value] of rows) {
  const type = key.slice(0, key.indexOf(':'));
  const term = key.slice(key.indexOf(':') + 1);
  const group = SHARD[type];
  if (!group) continue;
  const path = SPLIT.has(type) ? join(group, bucket(term) + '.gz') : group + '.gz';
  const list = shards.get(path) ?? [];
  list.push([term, value]);
  shards.set(path, list);
  counts[SHARD[type]] = (counts[SHARD[type]] ?? 0) + 1;
}
if (!shards.size) throw new Error('Refusing to write an empty knowledge pack.');

rmSync(output, { recursive: true, force: true });
let packed = 0, inflated = 0;
for (const [path, list] of [...shards].sort((a, b) => a[0].localeCompare(b[0]))) {
  list.sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
  const plain = Buffer.from(list.map(([term, value]) => `${term}\t${JSON.stringify(value)}\n`).join(''));
  const file = join(output, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, gzipSync(plain, { level: 9 }));
  packed += statSync(file).size;
  inflated += plain.length;
}

const files = (dir = output) => readdirSync(dir, { withFileTypes: true })
  .reduce((n, item) => n + (item.isDirectory() ? files(join(dir, item.name)) : 1), 0);
console.log(`server/knowledge/  ${(packed / 1048576).toFixed(2)} MB in ${files()} shards from ${(inflated / 1048576).toFixed(2)} MB of rows`);
console.log(`  words ${counts.words ?? 0}  countries ${counts.countries ?? 0}  places ${counts.places ?? 0}  elements ${counts.elements ?? 0}`);
console.log(`  airports ${counts.airports ?? 0}  states ${counts.states ?? 0}  timezones ${counts.timezones ?? 0}  spelling ${counts.spelling ?? 0}`);
console.log(`  largest shard ${(Math.max(...[...shards].map(([, list]) => list.length)) / 1000).toFixed(1)}k rows`);
