// The date questions, answered against a fixed clock so the tests mean something tomorrow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateAnswer } from '../../server/dates/answers.js';

const context = { now: new Date('2026-06-15T12:00:00Z'), zone: 'UTC' };

test('days until, and days since', () => {
  assert.equal(dateAnswer('how many days until 31 December 2026', context).answer, 'There are **199 days** until 31 December 2026.');
  assert.equal(dateAnswer('how many days since 1 January 2026', context).answer, '1 January 2026 was **165 days ago**.');
  assert.match(dateAnswer('how many days until 15 June 2026', context).answer, /^That is \*\*today\*\*/);
});

test('a span between two dates, in the unit asked for', () => {
  assert.equal(dateAnswer('how many days between 1 January 2026 and 31 December 2026', context).answer,
    'There are **364 days** between 1 January 2026 and 31 December 2026.');
  // 59 days is eight whole weeks; the remainder is not rounded up into a ninth.
  assert.equal(dateAnswer('how many weeks between 1 January 2026 and 1 March 2026', context).answer,
    'There are **8 weeks** between 1 January 2026 and 1 March 2026.');
});

test('a date a count of days lands on', () => {
  assert.equal(dateAnswer('what date is 30 days after 1 January 2026', context).answer,
    '30 days after 1 January 2026 is **31 January 2026**, a Saturday.');
  assert.equal(dateAnswer('what date is 2 weeks before 1 March 2026', context).answer,
    '2 weeks before 1 March 2026 is **15 February 2026**, a Sunday.');
  assert.equal(dateAnswer('what is the date in 10 days', context).answer, 'In 10 days it will be **25 June 2026**, a Thursday.');
});

test('which weekday a date falls on', () => {
  assert.equal(dateAnswer('what day of the week is 1 January 2027', context).answer, '1 January 2027 is a **Friday**.');
});

test('an age, counting a birthday only when it has happened', () => {
  assert.match(dateAnswer('how old is someone born on 15 June 1990', context).answer, /is \*\*36 years old\*\*/);
  assert.match(dateAnswer('how old is someone born on 16 June 1990', context).answer, /is \*\*35 years old\*\*/);
});

test('a question about nothing in particular is not a date question', () => {
  assert.equal(dateAnswer('what is the capital of kenya', context), undefined);
  assert.equal(dateAnswer('how many days until narnia', context), undefined);
});

// Month length and leap years need no "today", so they must answer even without a clock.
test('the length of a month, with and without a year', async () => {
  const { dateAnswer } = await import('../../server/dates/answers.js');
  const now = new Date('2026-06-15T12:00:00Z');
  assert.equal(dateAnswer('how many days in february 2028', { now, zone: 'UTC' }).answer, 'February has **29 days** in 2028.');
  assert.equal(dateAnswer('how many days are there in february', { now, zone: 'UTC' }).answer, 'February has **28 days** this year (2026).');
  assert.equal(dateAnswer('how many days in feb 2027', { now, zone: 'UTC' }).answer, 'February has **28 days** in 2027.');
  assert.equal(dateAnswer('how many days in december 2028', { now, zone: 'UTC' }).answer, 'December has **31 days** in 2028.');
});

test('leap years, by the Gregorian rule', async () => {
  const { dateAnswer } = await import('../../server/dates/answers.js');
  const now = new Date('2026-06-15T12:00:00Z');
  assert.match(dateAnswer('is 2028 a leap year', { now, zone: 'UTC' }).answer, /\*\*2028 is a leap year\.\*\*/);
  assert.match(dateAnswer('is 2027 a leap year', { now, zone: 'UTC' }).answer, /\*\*2027 is not a leap year\.\*\*/);
  assert.match(dateAnswer('how many days in 2028', { now, zone: 'UTC' }).answer, /366 days/);
  // 1900 is not a leap year: divisible by 100 and not by 400.
  assert.match(dateAnswer('is 1900 a leap year', { now, zone: 'UTC' }).answer, /not a leap year/);
  assert.match(dateAnswer('is 2000 a leap year', { now, zone: 'UTC' }).answer, /\*\*2000 is a leap year\.\*\*/);
});
