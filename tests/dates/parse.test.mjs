// Reading and writing a date, and refusing one the month does not have.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayNumber, formatDate, fromDayNumber, parseDate, valid } from '../../server/dates/parse.js';

test('the three ways a date is written', () => {
  for (const written of ['2026-12-31', '31 December 2026', 'December 31, 2026', '31 dec 2026']) {
    assert.deepEqual(parseDate(written), { year: 2026, month: 12, day: 31 }, written);
  }
});

test('a date with no year takes the fallback year', () => {
  assert.deepEqual(parseDate('1 january', { year: 2026 }), { year: 2026, month: 1, day: 1 });
  assert.equal(parseDate('1 january'), undefined);
});

test('a day the month does not have is not a date', () => {
  assert.equal(parseDate('31 february 2026'), undefined);
  assert.equal(parseDate('2026-13-01'), undefined);
  assert.equal(parseDate('next tuesday'), undefined);
  assert.equal(valid({ year: 2026, month: 2, day: 29 }), false, '2026 is not a leap year');
  assert.equal(valid({ year: 2028, month: 2, day: 29 }), true);
});

test('day numbers round-trip without a time zone', () => {
  const date = { year: 2026, month: 12, day: 31 };
  assert.deepEqual(fromDayNumber(dayNumber(date)), date);
});

test('a date is written the way a person writes it', () => {
  assert.equal(formatDate({ year: 2026, month: 1, day: 1 }), '1 January 2026');
  assert.equal(formatDate({ year: 2026, month: 12, day: 31 }), '31 December 2026');
});
