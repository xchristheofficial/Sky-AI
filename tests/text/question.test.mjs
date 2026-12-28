// Question tidying: contractions, "please", abbreviations, "author of". One place, so
// every reader sees the same sentence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanQuestion, subject } from '../../server/text/question.js';

test('contractions and possessives become words', () => {
  assert.equal(cleanQuestion("What's the capital of Kenya?"), 'what is the capital of kenya');
  assert.equal(cleanQuestion("Kenya's capital?"), 'kenya s capital');
});

test('the padding people type is dropped', () => {
  assert.equal(cleanQuestion('Please tell me the capital'), 'tell me the capital');
  assert.equal(cleanQuestion('Can you capital of France please'), 'capital of france');
});

test('abbreviations keep their letters and lose their dots', () => {
  assert.equal(cleanQuestion('Where is Washington D.C. ?'), 'where is washington dc');
});

test('"author of" is a question about writing', () => {
  assert.equal(cleanQuestion('Who is the author of Hamlet'), 'who wrote hamlet');
});

test('the subject has the question words taken off', () => {
  assert.equal(subject('what is serendipity'), 'serendipity');
  assert.equal(subject('define the word entropy'), 'entropy');
  assert.equal(subject('what does ubiquitous mean'), 'ubiquitous');
  // In practice it runs on a folded question, so the subject is already lower case.
  assert.equal(subject(cleanQuestion('Tell me about the Mali Empire')), 'mali empire');
});
