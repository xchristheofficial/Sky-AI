// Definitions and spelling, from the packed WordNet glosses.
//
// This file exists because a real question found a real crash: "define happy" has two senses,
// and the second was passed to a string helper as if it were a string. A reference layer may
// decline to answer; it may never throw — the person asking gets a blank bubble either way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { definitionAnswer, spellingAnswer, wordEntry } from '../../server/answers/words.js';

const fake = entries => (name, term) => (name === 'word' && term === 'happy' ? entries : undefined);

test('two senses are both shown', () => {
  const answer = definitionAnswer('define happy', 'happy', fake([
    { word: 'happy', definition: 'enjoying or showing or marked by joy' },
    { word: 'happy', definition: 'marked by good fortune' },
  ]));
  assert.match(answer.answer, /enjoying or showing/);
  assert.match(answer.answer, /Another meaning: marked by good fortune\./);
});

test('a definition that is not a string is declined, not thrown', () => {
  for (const definition of [undefined, null, 42, { gloss: 'x' }, '', '   ']) {
    assert.doesNotThrow(() => definitionAnswer('define happy', 'happy', fake([{ word: 'happy', definition }])));
    assert.equal(definitionAnswer('define happy', 'happy', fake([{ word: 'happy', definition }])), undefined, `${JSON.stringify(definition)} must decline`);
  }
});

test('a list of glosses is joined rather than dropped', () => {
  const answer = definitionAnswer('define happy', 'happy', fake([{ word: 'happy', definition: ['first gloss', 7, 'second gloss'] }]));
  assert.equal(answer.answer, '**happy** — first gloss; second gloss.');
});

test('an entry with a hole in it still answers from the good sense', () => {
  const answer = definitionAnswer('define happy', 'happy', fake([
    { word: 'happy', definition: undefined },
    { word: 'happy', definition: 'marked by good fortune' },
  ]));
  assert.match(answer.answer, /marked by good fortune/);
  assert.doesNotMatch(answer.answer, /undefined|Another meaning/);
});

test('a word the pack does not hold is left to the model', () => {
  assert.equal(definitionAnswer('define zzzqqq', 'zzzqqq', () => undefined), undefined);
  assert.equal(definitionAnswer('meaning of life', 'life', fake([{ word: 'life', definition: 'a characteristic state' }])), undefined);
});

test('spelling is exact when the word is packed', () => {
  const lookup = (name, term) => (term === 'necessary' ? [{ word: 'necessary', definition: 'needed' }] : undefined);
  assert.equal(spellingAnswer('how do you spell necessary', lookup).answer, '**necessary** is spelled n-e-c-e-s-s-a-r-y.');
  assert.equal(spellingAnswer('spell necessary', lookup).answer, '**necessary** is spelled n-e-c-e-s-s-a-r-y.');
  // Case is the headword's own, so a name stays a name.
  const named = (name, term) => (term === 'nairobi' ? [{ word: 'Nairobi', definition: 'the capital of Kenya' }] : undefined);
  assert.match(spellingAnswer('how do you spell nairobi', named).answer, /N-a-i-r-o-b-i/);
});

test('spelling declines on phrases, symbols and unknown words', () => {
  const lookup = (name, term) => (term === 'necessary' ? [{ word: 'necessary', definition: 'needed' }] : undefined);
  for (const q of ['how do you spell', 'how do you spell two words', 'how do you spell zzzqqq', 'how do you spell ***', 'what is the spelling of 12'])
    assert.equal(spellingAnswer(q, lookup) ?? undefined, undefined, q);
});

test('the plural tolerance still works', () => {
  const lookup = (name, term) => (term === 'mouse' ? [{ word: 'mouse', definition: 'a small rodent' }] : undefined);
  assert.ok(wordEntry('mice', lookup) === undefined);
  assert.ok(wordEntry('mouses', lookup));
});

// The unit layer reads a mass ounce against a volume as a fluid ounce: "how many ounces in a
// cup" has one answer, and it is not sixteen.
import { conversion } from '../../server/quick/units.js';

test('fluid ounces are inferred from the other side of the question', () => {
  assert.equal(conversion('how many ounces in a cup'), '1 cup is **8 fl oz**.');
  assert.equal(conversion('how many fl oz in a cup'), '1 cup is **8 fl oz**.');
  assert.match(conversion('convert 250 ml to fluid ounces'), /8\.45351 fl oz/);
  // A mass ounce stays a mass ounce.
  assert.equal(conversion('how many ounces in a pound'), '1 pound is **16 ounces**.');
  assert.equal(conversion('how many ounces in 100 grams').includes('fl oz'), false);
});
