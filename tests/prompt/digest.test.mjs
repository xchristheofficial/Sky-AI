// Turns that fall out of the prompt budget keep their thread: the earliest question (the
// topic), the most recent ones, and the opening of the last answer if there is room.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../../server/prompt/digest.js';

const ask = text => ({ role: 'user', text });
const say = text => ({ role: 'assistant', text });

test('the first question survives as the topic', () => {
  const dropped = [ask('How do solar panels work?'), say('They convert light.'), ask('What about cost?'), say('It varies.'), ask('And maintenance?')];
  const summary = digest(dropped, 240);
  assert.match(summary, /solar panels/);
  assert.match(summary, /maintenance/);
});

test('the budget is respected, and the oldest questions go first', () => {
  const dropped = [ask('Topic one'), ...Array.from({ length: 10 }, (_, i) => ask(`filler question number ${i} about something`))];
  const summary = digest(dropped, 160);
  assert.ok(summary.length <= 160, summary);
  assert.match(summary, /Topic one/);
});

test('an answer is quoted only when it fits', () => {
  const dropped = [ask('What is the capital of Kenya?'), say('Nairobi is the capital of Kenya.')];
  assert.match(digest(dropped, 200), /You answered: Nairobi/);
  assert.doesNotMatch(digest(dropped, 40), /You answered/);
});

test('nothing worth summarising is not a summary', () => {
  assert.equal(digest([], 200), '');
  assert.equal(digest([say('   ')], 200), '');
});
