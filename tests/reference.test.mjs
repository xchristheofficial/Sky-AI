// reference/ is generated from the pack, so a page can only claim what the pack holds.
// These tests spot-check that the two agree, which is what makes the directory usable as
// "what Sky knows" rather than decoration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const reference = join(root, 'reference');
const hasPages = existsSync(join(reference, 'countries', 'kenya.md'));
const read = file => readFileSync(join(reference, file), 'utf8');

test('every group has an index and pages', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  const index = read('README.md');
  for (const group of ['countries', 'elements', 'currencies', 'languages', 'cities']) {
    assert.ok(index.includes(`(${group}/)`), `${group} is linked from the index`);
    assert.ok(readdirSync(join(reference, group)).length > 0, `${group} has pages`);
  }
});

test('a country page says what the pack says', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  const page = read('countries/kenya.md');
  assert.match(page, /^# Kenya$/m);
  assert.match(page, /\*\*Capital:\*\* Nairobi/);
  assert.match(page, /\*\*Calling code:\*\* \+254/);
  assert.match(page, /\*\*Official languages:\*\* English and Swahili/);
});

test('an element page carries the converted temperatures', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  const page = read('elements/gold.md');
  assert.match(page, /^# Gold \(Au\)$/m);
  assert.match(page, /\*\*Atomic number:\*\* 79/);
  // Kelvin in the pack, °C on the page: 1337.33 K is 1,064 °C.
  assert.match(page, /\*\*Melting point:\*\* 1,064 °C/);
});

test('a city page carries the coordinates and the clock', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  const page = read('cities/nairobi-kenya.md');
  assert.match(page, /^# Nairobi, Kenya$/m);
  assert.match(page, /\*\*Population:\*\* 2,750,547/);
  assert.match(page, /1\.28° S, 36\.82° E/);
  assert.match(page, /\*\*Time zone:\*\* Africa\/Nairobi \(GMT\+3\)/);
});

test('a city page names the other places of the same name', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  // The same 8x rule the answerer uses is visible on the page: who else is called Paris.
  // The list is every namesake in the pack, so the assertion is on the line and one member.
  const paris = read('cities/paris-france.md');
  assert.match(paris, /^Other places called Paris: .+/m);
  assert.match(paris, /Texas, United States/);
});

test('the ranking page has the tables that belong to no single entity', { skip: !hasPages && 'run npm run build:reference first' }, () => {
  const page = read('rankings.md');
  assert.match(page, /^# Rankings and counts$/m);
  assert.match(page, /\*\*Countries:\*\* 247 across 7 continents/);
  assert.match(page, /\| 1 \| Russia \| 17,098,242 \|/);
  assert.match(read('README.md'), /\(rankings\.md\)/);
});

test('a missing field is stated, not invented', () => {
  // The generator writes "not in the pack" rather than leaving a blank that reads as zero.
  const source = readFileSync(join(root, 'scripts', 'build-reference.mjs'), 'utf8');
  assert.match(source, /_not in the pack_/);
  assert.doesNotMatch(source, /Math\.random|Date\.now\(\)/, 'the output is deterministic');
});
