// Properties of the whole pack, not of one row: every packed fact must still answer, answer
// in one well-formed sentence, and be reachable by the spelling a person would type.
//
// This is the test that found the special-letter bug: names like Ðà Lạt folded to a key
// nobody could type and sat in an unreachable shard. A sampled sweep is enough to catch it
// again — the failure was systematic, not per-row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pack = join(root, 'server', 'knowledge');
const built = existsSync(join(pack, 'countries.gz'));
const skip = !built && 'no pack built';

const { knowledgeFor } = await import('../server/knowledge.js');
const { lookup } = await import('../server/pack/index.js');
const { normalize } = await import('../server/text/normalize.js');

const rows = file => gunzipSync(readFileSync(join(pack, file))).toString('utf8').trim().split('\n').map(line => {
  const at = line.indexOf('\t');
  return JSON.parse(line.slice(at + 1));
});

const now = new Date('2026-01-01T00:00:00Z');
const ask = async q => (await knowledgeFor(null, [{ role: 'user', text: q }], now, 'UTC'))?.answer;

/** What every answer must be: one sentence, no placeholder, not a wall of text. */
function wellFormed(answer, question) {
  assert.ok(!/undefined|NaN|\[object|null\b/.test(answer), `${question} → ${answer}`);
  assert.ok(answer.length <= 400, `${question} is ${answer.length} characters`);
  assert.ok(/[.!?)]$/.test(answer.replaceAll('**', '')), `${question} does not end in a stop`);
}

test('every country answers the facts its row holds', { skip }, async () => {
  const seen = new Set();
  for (const country of rows('countries.gz')) {
    if (seen.has(country.name)) continue;
    seen.add(country.name);
    const term = country.name.replace(/^the /, '').toLowerCase();
    for (const [field, question] of [['capital', `what is the capital of ${term}`], ['currency', `what is the currency of ${term}`], ['area', `what is the area of ${term}`]]) {
      const answer = await ask(question);
      if (!country[field]) {
        assert.equal(answer, undefined, `${question} was answered without a ${field}`);
        continue;
      }
      assert.ok(answer, `${question} has no answer`);
      wellFormed(answer, question);
    }
  }
  assert.ok(seen.size > 200, `${seen.size} countries`);
});

test('every element answers its symbol, number and configuration', { skip }, async () => {
  for (const element of rows('elements.gz')) {
    const name = element.name.toLowerCase();
    for (const [field, question] of [['symbol', `what is the chemical symbol for ${name}`], ['number', `what is the atomic number of ${name}`], ['configuration', `what is the electron configuration of ${name}`]]) {
      const answer = await ask(question);
      assert.ok(answer, `${question} has no answer`);
      wellFormed(answer, question);
      assert.ok(element[field] != null, `${name} has no ${field} in the pack`);
    }
  }
});

test('a sampled city answers its population and its position', { skip }, async () => {
  const letters = ['a', 'b', 'c', 'd', 'e', 'k', 'l', 'm', 'n', 'p', 's', 't'];
  let checked = 0;
  for (const letter of letters) {
    const file = join(pack, 'places', `${letter}.gz`);
    if (!existsSync(file)) continue;
    const list = gunzipSync(readFileSync(file)).toString('utf8').trim().split('\n');
    for (const line of list.filter((_, at) => at % 40 === 0)) {
      const at = line.indexOf('\t');
      const [place] = JSON.parse(line.slice(at + 1));
      const population = await ask(`what is the population of ${place.name}`);
      assert.ok(population, `no population answer for ${place.name}`);
      wellFormed(population, place.name);
      // A town whose name is also an English word (Banderilla, Reading) is deliberately left
      // to the model: "where is Reading" is not obviously about the town.
      const key = normalize(place.name);
      const alsoAWord = lookup('word', key, true) && (place.population ?? 0) < 1000000;
      const where = await ask(`where is ${place.name}`);
      if (!alsoAWord) {
        assert.ok(where, `no location answer for ${place.name}`);
        wellFormed(where, place.name);
      }
      checked++;
    }
  }
  assert.ok(checked > 50, `${checked} cities`);
});

test('a shard key is reachable by typing it', { skip }, () => {
  for (const letter of ['a', 'k', 'l', 'm', 'z']) {
    const file = join(pack, 'places', `${letter}.gz`);
    if (!existsSync(file)) continue;
    for (const line of gunzipSync(readFileSync(file)).toString('utf8').split('\n').filter((_, at) => at % 200 === 0 && at)) {
      const key = line.slice(0, line.indexOf('\t'));
      assert.ok(lookup('place', key), `key ${key} is not reachable`);
    }
  }
});

test('letters NFKD leaves alone are folded, so a name is findable in ASCII', { skip }, async () => {
  // Ðà Lạt, Łódź, Đà Nẵng: the three shapes that used to fold into an unreachable shard.
  const dalat = await ask('where is da lat');
  assert.match(dalat, /Vietnam/);
  assert.match(await ask('where is Łódź'), /Poland/);
  assert.match(await ask('where is da nang'), /Vietnam/);
  assert.equal(normalize('Ðà Lạt'), 'da lat');
  assert.equal(normalize('Łódź'), 'lodz');
  assert.equal(normalize('Straße'), 'strasse');
});

test('the reverse indexes are consistent', { skip }, () => {
  for (const entry of rows('currency.gz')) {
    assert.ok(entry.code && entry.currency, 'a currency row has a code and a name');
    assert.ok(entry.countries.length >= 1, `${entry.currency} lists no countries`);
  }
  for (const entry of rows('language.gz')) {
    assert.ok(entry.countries.length >= 2, `${entry.language} is indexed with fewer than two countries`);
  }
});
