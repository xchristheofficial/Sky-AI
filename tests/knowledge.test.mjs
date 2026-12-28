// The reference pack is what lets Sky answer a factual question without asking
// the model. These tests pin the lookup contract in server/knowledge.js: the row
// format, the folding of a question, and the cases where it must stay silent.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const modulePath = join(here, '..', 'server', 'knowledge.js');

let knowledgeFor;
let workspace;

const rows = [
  ['country:kenya', { name: 'Kenya', capital: 'Nairobi', currency: 'Kenyan Shilling', continent: 'Africa' }],
  ['country:united states', { name: 'the United States', capital: 'Washington D.C.', currency: 'US Dollar', continent: 'North America' }],
  ['element:au', { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe] 4f14 5d10 6s1' }],
  ['element:gold', { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe] 4f14 5d10 6s1' }],
  ['element:79', { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe] 4f14 5d10 6s1' }],
  ['word:apple', [{ word: 'apple', definition: 'fruit with red or yellow or green skin and sweet to tart crisp whitish flesh', kind: 'noun' }]],
  ['word:blacksmith', [{ word: 'blacksmith', definition: 'a smith who forges and shapes iron with a hammer and anvil', kind: 'person' }]],
  ['word:serendipity', [{ word: 'serendipity', definition: 'good luck in making unexpected and fortunate discoveries', kind: 'noun' }]],
  // Deliberately numbered out of order: the pack must keep the packed order it is given.
  ['word:love', [
    { word: 'love', definition: 'a strong positive emotion of regard and affection', kind: 'noun' },
    { word: 'love', definition: 'sexual activities between two people', kind: 'noun' },
  ]],
];

before(() => {
  workspace = mkdtempSync(join(tmpdir(), 'sky-knowledge-'));
  mkdirSync(join(workspace, 'server'));
  const packed = rows
    .slice()
    .sort((a, b) => Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0])))
    .map(([key, value]) => `${key}\t${JSON.stringify(value)}\n`)
    .join('');
  writeFileSync(join(workspace, 'server', 'knowledge.gz'), gzipSync(Buffer.from(packed)));
  process.chdir(workspace);
});

after(() => {
  process.chdir(here);
  rmSync(workspace, { recursive: true, force: true });
});

// A reachable database with no subject notes: every answer below can then only
// come from the packed reference.
const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };
const offline = { from: () => chain };

before(async () => {
  ({ knowledgeFor } = await import(pathToFileURL(modulePath).href));
});

const ask = async question => knowledgeFor(offline, [{ role: 'user', text: question }]);

test('answers a capital question from the packed countries', async () => {
  const reply = await ask('What is the capital of Kenya?');
  assert.equal(reply.answer, 'The capital of Kenya is **Nairobi**.');
  assert.equal(reply.context, 'The capital of Kenya is Nairobi.');
});

test('accepts the article and possessive forms people actually type', async () => {
  // "Washington D.C." already ends in a full stop, so none is appended.
  assert.equal((await ask("What's the capital of the United States?")).answer,
    'The capital of the United States is **Washington D.C.**');
  assert.equal((await ask("What is Kenya's capital?")).answer, 'The capital of Kenya is **Nairobi**.');
});

test('reports currency and continent in a sentence', async () => {
  assert.equal((await ask('What currency does Kenya use?')).answer, 'Kenya uses the **Kenyan Shilling**.');
  assert.equal((await ask('What is the continent of Kenya?')).answer, 'Kenya is in **Africa**.');
});

test('finds elements by name, symbol and atomic number', async () => {
  assert.equal((await ask('What is the chemical symbol for gold?')).answer, 'The chemical symbol for gold is **Au**.');
  assert.equal((await ask('What is the atomic number of Au?')).answer,
    '**Gold** (Au) has atomic number **79**. Each atom has 79 protons.');
  const configuration = await ask('What is the electron configuration of gold?');
  assert.match(configuration.answer, /\[Xe\] 4f14 5d10 6s1/);
});

test('defines a word, preferring the first packed sense', async () => {
  assert.equal((await ask('Define serendipity')).answer,
    '**serendipity** — good luck in making unexpected and fortunate discoveries.');
  // Two senses are ambiguous, so this becomes a reference note for the model
  // rather than a direct answer — but the first sense must still be the common one.
  assert.equal((await ask('What is love?')).context, 'love: a strong positive emotion of regard and affection');
});

test('answers "who is" only when the word names a person', async () => {
  assert.match((await ask('Who is a blacksmith?')).answer, /^\*\*blacksmith\*\* — a smith who forges/);
  // Not a person, so no direct "who is" answer; at most a note for the model.
  assert.equal((await ask('Who is an apple?'))?.answer, undefined);
});

test('stays silent on an unanswerable factual question instead of quoting the question words', async () => {
  for (const question of [
    'What is the capital of Narnia?',
    'What is the atomic number of unobtainium?',
    'What currency does Atlantis use?',
    'How many protons does vibranium have?',
  ]) {
    assert.equal(await ask(question), undefined, `${question} must not produce reference notes`);
  }
});

test('declines questions that need live data or the model itself', async () => {
  assert.equal(await ask('What is the latest news today?'), undefined);
  assert.equal(await ask('Write me a poem about rain'), undefined);
  assert.equal(await ask('Summarise this document please, it is long'), undefined);
});
