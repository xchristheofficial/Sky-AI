#!/usr/bin/env node
/**
 * Builds server/knowledge.gz — the reference snapshot api/response.js consults
 * before the language model is asked anything.
 *
 *   npm run build:knowledge
 *
 * Rows are `type:term<TAB>JSON` sorted by UTF-8 key, which is what lets
 * server/knowledge.js binary-search the packed buffer without parsing it.
 * Sources and licences: public/knowledge-credits.txt.
 *
 * The output is deliberately reproducible: same inputs, same bytes (keys
 * sorted with Buffer.compare, gzip written without a timestamp), so a rebuild
 * only changes the file when the source data changes.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'server', 'knowledge.gz');
const require = createRequire(import.meta.url);

// The same folding server/knowledge.js applies to a question before it looks a
// term up, so every key here matches what a user can actually type.
const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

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
    let at = 5 + count * 2;
    for (let i = 0; i < pointers && Number.isFinite(pointers); i++, at += 4) {
      // '@' is a hypernym, '@i' an instance hypernym: both are "is a kind of".
      if (meta[at] === '@' || meta[at] === '@i') parents.push(meta[at + 1]);
    }
    list.push({ offset: meta[0], words, parents, gloss: definition(line.slice(bar + 2)) });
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
function addWord(lemma, gloss, kind, offset) {
  const display = lemma.replace(/_/g, ' ').trim();
  if (display.length < 2 || display.length > 40 || display.split(' ').length > 3 || !/[a-z]/i.test(display)) return;
  const key = normalize(display);
  if (!key) return;
  const entries = words.get(key) ?? [];
  // Two senses are enough to disambiguate "bank" or "light" without bloating
  // the pack; the model writes its own answer from the note it is given.
  if (entries.some(entry => entry.definition === gloss)) return;
  entries.push({ word: display, definition: gloss, kind, rank: RANK.get(`${lemma}@${offset}`) ?? 99 });
  words.set(key, entries);
}

for (const [file, kind] of FILES) {
  const list = synsets(file);
  const isPerson = kind === 'noun' ? personFinder(list) : () => false;
  for (const synset of list) {
    const type = isPerson(synset.offset) ? 'person' : kind;
    for (const lemma of synset.words) addWord(lemma, synset.gloss, type, synset.offset);
  }
}

for (const [term, unsorted] of words) {
  // Two senses are enough to disambiguate "bank" or "light" without bloating
  // the pack; the model writes its own answer from the note it is given.
  const entries = unsorted.sort((a, b) => a.rank - b.rank).slice(0, 2).map(({ word, definition, kind }) => ({ word, definition, kind }));
  if (entries.length && entries.every(entry => entry.definition.length >= 6)) rows.set(`word:${term}`, entries);
}

/* -------------------------------------------------------------- Countries -- */

const { countries, continents } = await import('countries-list');
const currency = require('currency-codes');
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

for (const country of Object.values(countries)) {
  if (!country.name || !country.capital) continue;
  const name = TAKES_THE.has(country.name) ? `the ${country.name}` : country.name;
  const value = { name, capital: country.capital, currency: money(country.currency), continent: continents[country.continent] };
  for (const term of [country.name, ...(country.alias ?? [])]) put('country', term, value);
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
for (const city of cities) {
  if (!(city.population >= 15000) || !Array.isArray(city.loc?.coordinates)) continue;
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
}
for (const [term, list] of places) {
  // Biggest first, four at most: enough to offer "did you mean" without noise.
  rows.set(`place:${term}`, list.sort((a, b) => b.population - a.population).slice(0, 4));
}

/* --------------------------------------------------------------- Elements -- */

const elements = require('periodic-table-data/periodicTableData.json');
for (const element of Array.isArray(elements) ? elements : Object.values(elements)) {
  const { name, symbol, atomicNumber, electronConfiguration } = element;
  if (!name || !symbol || !atomicNumber) continue;
  const value = { name, symbol, number: atomicNumber, configuration: electronConfiguration };
  put('element', name, value);
  put('element', symbol, value);
  put('element', String(atomicNumber), value);
}

/* ------------------------------------------------------------------ Write -- */

const sorted = [...rows.entries()].sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])));
const plain = Buffer.from(sorted.map(([key, value]) => `${key}\t${JSON.stringify(value)}\n`).join(''));
if (!sorted.length) throw new Error('Refusing to write an empty knowledge pack.');

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, gzipSync(plain, { level: 9 }));

const count = type => sorted.filter(([key]) => key.startsWith(type + ':')).length;
console.log(`knowledge.gz  ${(statSync(output).size / 1048576).toFixed(2)} MB from ${(plain.length / 1048576).toFixed(2)} MB of rows`);
console.log(`  words ${count('word')}  countries ${count('country')}  places ${count('place')}  elements ${count('element')}`);
