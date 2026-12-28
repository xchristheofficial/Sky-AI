// Typo tolerance is spent only after an exact miss, and only within the allowance for the
// term's length. These tests fix both the reach and the limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { near } from '../../server/pack/near.js';

const data = Buffer.from(['kenya\t1', 'kestrel\t2', 'kettle\t3', 'keyboard\t4', 'kuwait\t5'].join('\n') + '\n');

test('finds the intended line from the insertion point', () => {
  assert.equal(near(data, Buffer.from('kenyaa'), 'kenyaa', 1)?.term, 'kenya');
});

test('refuses a correction beyond the limit', () => {
  assert.equal(near(data, Buffer.from('kenyaa'), 'kenyaa', 0), undefined);
  assert.equal(near(data, Buffer.from('kzzzzzz'), 'kzzzzzz', 1), undefined);
});

test('prefers the closer candidate when two are in reach', () => {
  assert.equal(near(data, Buffer.from('kettl'), 'kettl', 2)?.term, 'kettle');
});

test('the first row of a shard can be corrected too', () => {
  // "aapple" sorts before "apple", so the only candidate is the very first line.
  const head = Buffer.from(['apple\t1', 'banana\t2'].join('\n') + '\n');
  assert.equal(near(head, Buffer.from('aapple'), 'aapple', 1)?.term, 'apple');
});
