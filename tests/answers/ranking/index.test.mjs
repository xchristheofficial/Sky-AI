// The chain, and the shapes that keep an unanswerable ranking question quiet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RANKING_SHAPES, rankingAnswer } from '../../../server/answers/ranking/index.js';
import { lookup } from './fixture.mjs';

test('superlatives, comparisons and counts all answer through one call', () => {
  assert.match(rankingAnswer('what is the largest country', lookup).answer, /Russia/);
  assert.match(rankingAnswer('is kenya bigger than uganda', lookup).answer, /bigger/);
  assert.match(rankingAnswer('how many countries are there', lookup).answer, /247/);
  assert.equal(rankingAnswer('what is the capital of kenya', lookup), undefined);
});

test('every shape is listed and none catches authorship', () => {
  assert.ok(RANKING_SHAPES.length >= 10);
  for (const pattern of RANKING_SHAPES) assert.ok(!pattern.test('who wrote hamlet'), String(pattern));
});

test('an unanswerable superlative still matches a shape', () => {
  for (const q of ['what is the largest country in narnia', 'how many countries are in narnia']) {
    assert.ok(RANKING_SHAPES.some(pattern => pattern.test(q)), q);
  }
});
