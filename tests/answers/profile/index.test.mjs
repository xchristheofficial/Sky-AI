// The chain, and the list of shapes that keeps a missing country silent instead of chatty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILE_SHAPES, profileAnswer } from '../../../server/answers/profile/index.js';
import { lookup } from './countries.mjs';

test('the four readers answer their own questions', () => {
  assert.match(profileAnswer('what is the area of kenya', lookup).answer, /km²/);
  assert.match(profileAnswer('what countries border kenya', lookup).answer, /borders/);
  assert.match(profileAnswer('what is a person from kenya called', lookup).answer, /Kenyan/);
  assert.match(profileAnswer('is kenya landlocked', lookup).answer, /not landlocked/);
  assert.equal(profileAnswer('what is the capital of kenya', lookup), undefined);
});

test('every shape is listed, and every listed shape is a shape', () => {
  assert.ok(PROFILE_SHAPES.length >= 15);
  for (const pattern of PROFILE_SHAPES) {
    assert.ok(pattern instanceof RegExp);
    // No profile shape may be so loose that it swallows an authorship question.
    assert.ok(!pattern.test('who wrote hamlet'), `shape ${pattern} catches "who wrote hamlet"`);
  }
});

test('a question about a country the pack does not hold matches a shape', () => {
  // These are the questions knowledge.js refuses to answer with notes about their words.
  for (const q of ['what is the area of narnia', 'what countries border narnia', 'is narnia landlocked', 'what is the domain of narnia']) {
    assert.ok(PROFILE_SHAPES.some(pattern => pattern.test(q)), q);
  }
});
