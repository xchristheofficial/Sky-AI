// The social half of a conversation, answered without a model.
//
// A preview has no model, and "hello" used to come back as "the model could not be reached" —
// a dead end in the first message a person ever sends. Every line the stand-in produces is
// deterministic and true, so the test here is the same one the pack is held to: it answers when
// it should, it says nothing when it should not, and it never invents a capability.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standIn } from '../server/stand-in.js';

const now = new Date('2026-12-28T15:00:00Z');
const ask = (text, zone = 'Africa/Nairobi') => standIn(text, { now, zone });

const SPEAKS = [
  'hi', 'Hello!', 'hey', 'good morning', 'habari', 'jambo', 'how are you', 'who are you',
  'what is your name', 'who made you', 'what can you do', 'help', 'thanks', 'asante sana',
  'bye', 'goodbye', 'sorry', 'ok', 'tell me a joke', 'i love you', 'what is today’s date',
  'are you human', 'are you an ai', 'i am tired',
];

test('it answers what needs no model', () => {
  for (const text of SPEAKS) {
    const reply = ask(text);
    assert.ok(reply, `${JSON.stringify(text)} must be answered`);
    assert.ok(['Sky', 'Calendar'].includes(reply.label), `${text}: ${reply.label}`);
    assert.ok(reply.answer.length > 0 && reply.answer.length <= 400, `${text}: ${reply.answer}`);
    assert.doesNotMatch(reply.answer, /undefined|NaN|\[object|model could not be reached/);
  }
});

test('it stays out of the way of real questions', () => {
  for (const text of ['write me a poem', 'capital of kenya', 'explain quantum mechanics', 'what is love', 'how do i bake bread', 'why is the sky blue'])
    assert.equal(ask(text), undefined, `${JSON.stringify(text)} belongs to the pack or the model`);
});

test('a greeting is not mistaken for a question about greeting', () => {
  assert.ok(ask('hi'));
  assert.equal(ask('what does hi mean'), undefined);
  assert.equal(ask('hello kitty release date'), undefined);
});

test('the date is the date, in the person’s zone', () => {
  assert.match(ask('what is today’s date').answer, /Monday, 28 December 2026/);
  // Just after midnight in Nairobi is still the previous day in UTC.
  const late = new Date('2026-12-28T22:30:00Z');
  assert.match(standIn('what day is it', { now: late, zone: 'Africa/Nairobi' }).answer, /Tuesday, 29 December 2026/);
  assert.match(standIn('what day is it', { now: late, zone: '' }).answer, /Monday, 28 December 2026/);
});

test('the same joke answers the same request, and there is more than one', () => {
  assert.equal(ask('tell me a joke').answer, ask('tell me a joke').answer);
  const jokes = ['tell me a joke', 'say something funny', 'make me laugh', 'another joke', 'got any jokes', 'know any jokes'].map(t => ask(t).answer);
  assert.ok(new Set(jokes).size >= 4, `six phrasings must not land on one joke: ${new Set(jokes).size}`);
});

test('capability claims are ones this build can keep', () => {
  const reply = ask('what can you do').answer;
  assert.match(reply, /arithmetic|facts/i);
  assert.doesNotMatch(reply, /browse|internet|remember|generate images?|code for you/i);
});

test('nothing hostile gets through', () => {
  for (const text of ['', ' ', '\n\n', '\u0000', '?', '🤖'.repeat(40), 'hi '.repeat(300), 'مرحبا', 'こんにちは', undefined, null, 42, {}])
    assert.doesNotThrow(() => standIn(text, { now, zone: 'Africa/Nairobi' }));
  assert.equal(standIn('a'.repeat(241), { now }), undefined);
});
