// The pack is sharded so a cold start inflates only what a question needs. These tests
// prove the lookup depends on one shard at a time: delete the words shard and capitals
// still answer, delete one letter's worth of places and only those places go missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writePack } from './fixture-pack.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const modulePath = join(here, '..', 'server', 'knowledge.js');
const chain = { select: () => chain, order: () => chain, limit: () => chain, abortSignal: async () => ({ data: [], error: null }) };

const rows = [
  ['country:kenya', { name: 'Kenya', capital: 'Nairobi', currency: 'Kenyan Shilling', continent: 'Africa' }],
  ['place:austin', [{ name: 'Austin', region: 'Texas', country: 'United States', continent: 'North America', lat: 30.27, lon: -97.74, id: 1, population: 1028225 }]],
  ['place:mombasa', [{ name: 'Mombasa', region: '', country: 'Kenya', continent: 'Africa', lat: -4.05, lon: 39.66, id: 2, population: 1208333 }]],
  ['element:au', { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe] 4f14 5d10 6s1' }],
  ['element:gold', { name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe] 4f14 5d10 6s1' }],
  ['word:serendipity', [{ word: 'serendipity', definition: 'good luck in making unexpected and fortunate discoveries', kind: 'noun' }]],
  ['word:mombasa', [{ word: 'mombasa', definition: 'a port city in southern Kenya', kind: 'noun' }]],
];

let workspace;
const ask = (knowledgeFor, text) => knowledgeFor({ from: () => chain }, [{ role: 'user', text }]);

before(async () => {
  workspace = mkdtempSync(join(tmpdir(), 'sky-shards-'));
  mkdirSync(join(workspace, 'server'));
  writePack(workspace, rows);
  process.chdir(workspace);
  // Only the shard under test is left on disk: nothing may reach for a global pack.
  rmSync(join(workspace, 'server', 'knowledge', 'words'), { recursive: true, force: true });
  rmSync(join(workspace, 'server', 'knowledge', 'places', 'm.gz'));
});

after(() => {
  process.chdir(here);
  rmSync(workspace, { recursive: true, force: true });
});

test('a missing words shard leaves capitals, elements and places working', async () => {
  const { knowledgeFor } = await import(pathToFileURL(modulePath).href + '?shards');
  assert.equal((await ask(knowledgeFor, 'What is the capital of Kenya?')).answer, 'The capital of Kenya is **Nairobi**.');
  assert.equal((await ask(knowledgeFor, 'What is the symbol for gold?')).answer, 'The chemical symbol for gold is **Au**.');
  assert.equal((await ask(knowledgeFor, 'Where is Austin?')).answer, 'Austin is in **Texas, United States**, in North America.');
});

test('only the deleted letter bucket goes missing', async () => {
  const { knowledgeFor } = await import(pathToFileURL(modulePath).href + '?shards2');
  assert.equal(await ask(knowledgeFor, 'Where is Mombasa?'), undefined, 'the m bucket was removed');
  assert.equal((await ask(knowledgeFor, 'Define serendipity')), undefined, 'the words shard was removed');
});

test('an unsharded checkout answers nothing and throws nothing', async () => {
  const { knowledgeFor } = await import(pathToFileURL(modulePath).href + '?shards3');
  assert.equal(await ask(knowledgeFor, 'Define anything'), undefined);
  assert.equal(await ask(knowledgeFor, 'Where is Mombasa?'), undefined);
});
