// The shard format is `term<TAB>json` lines, sorted by the bytes of the term. These tests
// pin the reader against a synthetic buffer, so a change to the layout fails here rather
// than in production.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { row, seek, valueAt } from '../../server/pack/bytes.js';

const buffer = (pairs) => Buffer.from(pairs.map(([term, value]) => `${term}\t${JSON.stringify(value)}\n`).join(''));
const data = buffer([['apple', { n: 1 }], ['banana', { n: 2 }], ['cherry', { n: 3 }]]);

test('finds a row that is there', () => {
  const hit = seek(data, Buffer.from('banana'));
  assert.equal(hit.found, true);
  assert.deepEqual(valueAt(data, hit), { n: 2 });
});

test('reports where a missing row would go', () => {
  const hit = seek(data, Buffer.from('blueberry'));
  assert.equal(hit.found, false);
  // "blueberry" sorts between banana and cherry; the reader lands on the line after the
  // gap, which is where a new row would be inserted.
  assert.equal(row(data, hit.start).term, 'cherry');
});

test('a key past the end and a key before the start both miss cleanly', () => {
  assert.equal(seek(data, Buffer.from('zzz')).found, false);
  assert.equal(seek(data, Buffer.from('aardvark')).found, false);
  assert.equal(row(data, seek(data, Buffer.from('aardvark')).start).term, 'apple');
});

test('the first and last rows are found at the edges', () => {
  assert.deepEqual(valueAt(data, seek(data, Buffer.from('apple'))), { n: 1 });
  assert.deepEqual(valueAt(data, seek(data, Buffer.from('cherry'))), { n: 3 });
});
