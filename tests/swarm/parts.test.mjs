// One question, several facts: the split must find fields and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explode, segment } from '../../server/swarm/parts.js';

test('segments a folded field list, two-word fields first', () => {
  assert.deepEqual(segment('capital currency area'), ['capital', 'currency', 'area']);
  assert.deepEqual(segment('capital city and official name'), ['capital city', 'official name']);
  assert.equal(segment('capital zebra'), undefined);
});

test('explodes two, three and four facts about one subject', () => {
  assert.deepEqual(explode('what is the capital and currency of kenya'), ['what is the capital of kenya', 'what is the currency of kenya']);
  assert.deepEqual(explode('what are the capital currency and area of japan'),
    ['what is the capital of japan', 'what is the currency of japan', 'what is the area of japan']);
  assert.equal(explode('what is the capital continent currency area and demonym of kenya'), undefined);
});

test('a single fact is not a compound question', () => {
  assert.equal(explode('what is the capital of kenya'), undefined);
  assert.equal(explode('capital and currency of japan').length, 2);
});

test('a comparison is left alone', () => {
  assert.equal(explode('a language and a dialect of english'), undefined);
});
