// The corpus is generated from the pack, and every pair in it must be a pair the app would
// actually give: the round-trip test answers each generated question with the real readers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GENERATORS, pair } from '../scripts/corpus/records.mjs';
import { SHARD } from '../scripts/corpus/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pack = existsSync(join(root, 'server', 'knowledge', 'countries.gz'));

const kenya = {
  name: 'Kenya', capital: 'Nairobi', currency: 'Kenyan Shilling', continent: 'Africa', phone: '254',
  languages: ['English', 'Swahili'], area: 580367, borders: ['Uganda', 'Tanzania'], demonym: 'Kenyan',
  official: 'Republic of Kenya', tld: '.ke', landlocked: false, names: { French: 'Kenya' },
};

test('a record is one user turn and one answer', () => {
  const record = pair('What is the capital of Kenya?', 'The capital of Kenya is **Nairobi**.', { kind: 'country', term: 'Kenya' });
  assert.equal(record.messages.length, 2);
  assert.equal(record.messages[0].role, 'user');
  assert.equal(record.messages[1].role, 'assistant');
  assert.equal(record.kind, 'country');
});

test('every field of a country becomes a question', () => {
  const records = [...GENERATORS.country(['kenya', kenya])];
  const asked = records.map(record => record.messages[0].content);
  assert.ok(asked.includes('What is the capital of Kenya?'));
  assert.ok(asked.includes('What is the area of Kenya?'));
  assert.ok(asked.includes('What countries border Kenya?'));
  assert.ok(asked.includes('Is Kenya landlocked?'));
  assert.ok(asked.includes('What is Kenya called in French?'));
  assert.ok(records.every(record => !record.messages[1].content.includes('undefined')));
});

test('a country with nothing in a field is not asked about it', () => {
  const sparse = [...GENERATORS.country(['nowhere', { name: 'Nowhere' }])];
  assert.deepEqual(sparse, []);
});

test('every kind reads a shard that exists, except the exact answers', () => {
  // The quick pairs are computed, not read: they have no shard to read from, and an empty
  // shard name is how the driver knows to call the generator directly.
  for (const name of Object.keys(GENERATORS)) {
    if (name === 'quick') assert.equal(SHARD[name], '');
    else assert.ok(SHARD[name], `${name} has a shard`);
  }
});

test('a ranking pair is answered by the ranking readers', { skip: !pack && 'no pack built' }, async () => {
  const { knowledgeFor } = await import('../server/knowledge.js');
  const { lookup } = await import('../server/pack/index.js');
  for (const term of ['country count', 'country landlocked', 'country un member', 'country area', 'country area africa', 'city population', 'city kenya', 'country count africa']) {
    const record = lookup('ranking', term);
    if (!record) continue;
    for (const { messages } of GENERATORS.ranking([term, record])) {
      const answer = await knowledgeFor(null, [{ role: 'user', text: messages[0].content }], new Date('2026-01-01T00:00:00Z'), 'UTC');
      assert.equal(answer?.answer, messages[1].content, messages[0].content);
    }
  }
});

test('every exact-answer pair is answered by the layer that generated it', { skip: !pack && 'no pack built' }, async () => {
  const { knowledgeFor } = await import('../server/knowledge.js');
  const { exact } = await import('../scripts/corpus/records.mjs');
  let checked = 0;
  for (const { messages } of exact()) {
    const answer = await knowledgeFor(null, [{ role: 'user', text: messages[0].content }], new Date('2026-06-15T12:00:00Z'), 'UTC');
    assert.equal(answer?.answer, messages[1].content, messages[0].content);
    checked++;
  }
  assert.ok(checked >= 15, `${checked} exact pairs`);
});

test('the generators are deterministic', () => {
  assert.deepEqual([...GENERATORS.country(['kenya', kenya])], [...GENERATORS.country(['kenya', kenya])]);
});

test('generated questions are answered the same way by the readers', { skip: !pack && 'no pack built' }, async () => {
  const { knowledgeFor } = await import('../server/knowledge.js');
  const { lookup } = await import('../server/pack/index.js');
  // The row the app actually holds, not a fixture: a corpus that disagrees with the pack
  // would teach the wrong thing.
  for (const term of ['kenya', 'japan', 'iceland']) {
    const record = lookup('country', term);
    if (!record) continue;
    for (const { messages } of GENERATORS.country([term, record])) {
      const answer = await knowledgeFor(null, [{ role: 'user', text: messages[0].content }], new Date('2026-01-01T00:00:00Z'), 'UTC');
      assert.equal(answer?.answer, messages[1].content, messages[0].content);
    }
  }
});
