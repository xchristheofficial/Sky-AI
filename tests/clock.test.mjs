// Local time answers come from the packed IANA zones, not from the model and not
// from a network call. These tests fix the wording and — more importantly — the
// questions this must refuse to answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseClock, parseZone, validZone, clockFor, zoneFor } from '../server/clock.js';

const now = new Date('2026-12-28T09:30:00Z');
const tokyo = { name: 'Tokyo', region: '', country: 'Japan', tz: 'Asia/Tokyo' };
const nairobi = { name: 'Nairobi', region: '', country: 'Kenya', tz: 'Africa/Nairobi' };
const washington = { name: 'Washington', region: 'District of Columbia', country: 'United States', tz: 'America/New_York' };
const places = { tokyo: [tokyo], nairobi: [nairobi], washington: [washington], nowhere: [{ name: 'Nowhere', country: 'Atlantis' }] };
const find = name => places[name];

test('parses the ways people ask for a clock or a date', () => {
  assert.deepEqual(parseClock('What time is it in Tokyo?'), { kind: 'time', place: 'tokyo' });
  assert.deepEqual(parseClock("What's the local time in Tokyo"), { kind: 'time', place: 'tokyo' });
  assert.deepEqual(parseClock('current time in Tokyo'), { kind: 'time', place: 'tokyo' });
  assert.deepEqual(parseClock('Time in Tokyo'), { kind: 'time', place: 'tokyo' });
  assert.deepEqual(parseClock('What is the date in Tokyo?'), { kind: 'date', place: 'tokyo' });
  assert.deepEqual(parseClock("What's today's date in Tokyo?"), { kind: 'date', place: 'tokyo' });
  assert.deepEqual(parseClock('What day is it in Nairobi?'), { kind: 'day', place: 'nairobi' });
});

test('does not mistake definitions or other questions for clock questions', () => {
  for (const text of [
    'What is time?',
    'What is a time zone?',
    'What is the date palm?',
    'Explain the history of timekeeping',
    'What is the capital of Kenya?',
  ]) {
    assert.equal(parseClock(text), undefined, `"${text}" is not a clock question`);
  }
});

test('recognises the bare form only when it is asking about now', () => {
  assert.deepEqual(parseClock('What time is it?'), { kind: 'time' });
  assert.deepEqual(parseClock('what is the date today'), { kind: 'date' });
  assert.equal(parseClock('What is time'), undefined);
});

test('answers a city clock from the packed zone', () => {
  const reply = clockFor('What time is it in Tokyo?', find, now);
  assert.equal(reply.answer, 'It is **18:30** in Tokyo, Japan (GMT+9).');
  assert.match(reply.context, /Tokyo, Japan: 18:30 on Monday, 28 December 2026, time zone Asia\/Tokyo/);
});

test('answers dates and weekdays without a clock', () => {
  assert.equal(clockFor('What is the date in Tokyo?', find, now).answer,
    'It is **Monday, 28 December 2026** in Tokyo, Japan (GMT+9).');
  assert.equal(clockFor('What day is it in Nairobi?', find, now).answer,
    'It is **Monday** in Nairobi, Kenya.');
});

test('a country answers with its capital, and an exact country beats a similar city', () => {
  const capitals = { kenya: { country: 'Kenya', capital: 'nairobi' }, 'united states': { country: 'the United States', capital: 'washington' } };
  const capitalOf = (name, exact = false) => (exact ? capitals[name] : undefined);
  assert.equal(clockFor('What time is it in Kenya?', find, now, '', capitalOf).answer,
    'It is **12:30** in Nairobi, the capital of Kenya (GMT+3).');
  assert.equal(clockFor('What day is it in the united states?', find, now, '', capitalOf).answer,
    'It is **Monday** in Washington, the capital of the United States.');
  // Without a country to match, the city lookup still answers.
  assert.equal(clockFor('What time is it in Tokyo?', find, now, '', capitalOf).answer,
    'It is **18:30** in Tokyo, Japan (GMT+9).');
  // A country whose capital the pack cannot place is silence, not a guess.
  assert.equal(clockFor('What time is it in Kenya?', () => undefined, now, '', capitalOf), undefined);
});

test('names the zone behind "what time zone is X in"', () => {
  assert.equal(clockFor('What time zone is Tokyo in?', find, now), undefined);
  assert.equal(zoneFor('What time zone is Tokyo in?', find, now).answer,
    'Tokyo, Japan is on **Asia/Tokyo** (GMT+9).');
  assert.equal(zoneFor('What is the time zone of Kenya?', find, now, (name, exact = false) => (exact && name === 'kenya' ? { country: 'Kenya', capital: 'nairobi' } : undefined)).answer,
    'Nairobi, the capital of Kenya, is on **Africa/Nairobi** (GMT+3).');
  assert.equal(zoneFor('What time zone is Atlantis in?', find, now), undefined);
  assert.equal(parseZone('What is the time zone of Tokyo?'), 'tokyo');
  assert.equal(parseZone('What time is it?'), '');
});

test('uses the caller zone when no city is named, and a city name that reads', () => {
  const reply = clockFor('What time is it?', find, now, 'America/New_York');
  assert.equal(reply.answer, 'It is **04:30** in your time zone (New York, GMT-5).');
});

test('stays silent without a zone, an unknown city, or a place without a zone', () => {
  assert.equal(clockFor('What time is it?', find, now), undefined);
  assert.equal(clockFor('What time is it?', find, now, 'Not/AZone'), undefined);
  assert.equal(clockFor('What time is it in Atlantis?', find, now), undefined);
  assert.equal(clockFor('What time is it in Nowhere?', find, now), undefined);
});

test('rejects zone strings that are not plain IANA names', () => {
  assert.equal(validZone('Europe/London'), 'Europe/London');
  assert.equal(validZone('UTC'), 'UTC');
  for (const bad of ['', 'Europe/London\nX-Injected: 1', '../../etc/passwd', 'A'.repeat(80), null, 42, 'Etc/GMT+25']) {
    assert.equal(validZone(bad), '', `${String(bad)} must be refused`);
  }
});
