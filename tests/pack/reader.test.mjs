// Which file a row kind lives in. A new kind has to be registered in the builder, the
// loader and the fixture helper; this pins the loader's half.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARD, SPLIT, shardFor } from '../../server/pack/reader.js';

test('unsplit kinds are one file each', () => {
  assert.equal(shardFor('country', 'kenya'), 'server/knowledge/countries.gz');
  assert.equal(shardFor('element', 'gold'), 'server/knowledge/elements.gz');
  assert.equal(shardFor('currency', 'eur'), 'server/knowledge/currency.gz');
  assert.equal(shardFor('language', 'swahili'), 'server/knowledge/language.gz');
});

test('split kinds get one file per leading character', () => {
  assert.equal(shardFor('word', 'serendipity'), 'server/knowledge/words/s.gz');
  assert.equal(shardFor('place', 'tokyo'), 'server/knowledge/places/t.gz');
  assert.equal(shardFor('relation', 'hot'), 'server/knowledge/relations/h.gz');
});

test('anything that is not a letter or digit shares one bucket', () => {
  assert.equal(shardFor('word', "'tis"), 'server/knowledge/words/_.gz');
  assert.equal(shardFor('place', '1st district'), 'server/knowledge/places/1.gz');
});

test('the split set names only kinds that have a shard', () => {
  for (const kind of SPLIT) assert.ok(SHARD[kind], kind);
});
