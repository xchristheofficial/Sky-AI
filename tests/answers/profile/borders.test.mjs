// Neighbours, counted, listed, and checked one at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { borders } from '../../../server/answers/profile/borders.js';
import { lookup } from './countries.mjs';

test('lists every neighbour in one sentence', () => {
  assert.equal(borders('what countries border kenya', lookup).answer,
    'Kenya borders **Ethiopia, Somalia, South Sudan, Tanzania, and Uganda**.');
});

test('counts them', () => {
  assert.match(borders('how many countries border kenya', lookup).answer, /^\*\*5\*\* countries border Kenya:/);
});

test('confirms and denies a single neighbour', () => {
  assert.match(borders('does kenya border tanzania', lookup).answer, /^Yes — \*\*Tanzania\*\* is one of Kenya's 5 neighbours\./);
  assert.match(borders('does kenya border china', lookup).answer, /^No\. Kenya does not border China; its neighbours are /);
});

test('an island has no land borders, which is a fact and not a gap', () => {
  assert.match(borders('what countries border japan', lookup).answer, /Japan has \*\*no land borders\*\*/);
  assert.match(borders('does japan border china', lookup).answer, /^No — Japan has \*\*no land borders\*\*/);
});

test('a country outside the pack stays silent', () => {
  assert.equal(borders('what countries border narnia', lookup), undefined);
  assert.equal(borders('what countries border', lookup), undefined);
});
