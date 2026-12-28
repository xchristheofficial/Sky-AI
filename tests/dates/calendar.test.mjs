// Calendar arithmetic that cannot be moved by the machine's own clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, addMonths, addYears, daysBetween, today, weekday, yearsBetween } from '../../server/dates/calendar.js';

const noon = new Date('2026-06-15T12:00:00Z');

test('today is today in the caller zone, not in the machine zone', () => {
  assert.deepEqual(today(noon, 'UTC'), { year: 2026, month: 6, day: 15 });
  // 12:00 UTC is already the next day in Kiritimati (UTC+14) and still the 14th in Honolulu.
  assert.deepEqual(today(noon, 'Pacific/Kiritimati'), { year: 2026, month: 6, day: 16 });
  assert.deepEqual(today(noon, 'Pacific/Honolulu'), { year: 2026, month: 6, day: 15 });
  assert.deepEqual(today(noon, 'Not/AZone'), { year: 2026, month: 6, day: 15 }, 'an unknown zone falls back to UTC');
});

test('days, months and years are added without drifting', () => {
  assert.deepEqual(addDays({ year: 2026, month: 1, day: 1 }, 30), { year: 2026, month: 1, day: 31 });
  // 31 January plus a month is the end of February, not the 3rd of March.
  assert.deepEqual(addMonths({ year: 2026, month: 1, day: 31 }, 1), { year: 2026, month: 2, day: 28 });
  assert.deepEqual(addMonths({ year: 2026, month: 12, day: 15 }, 1), { year: 2027, month: 1, day: 15 });
  assert.deepEqual(addYears({ year: 2028, month: 2, day: 29 }, 1), { year: 2029, month: 2, day: 28 });
});

test('weekdays, day counts and ages', () => {
  assert.equal(weekday({ year: 2027, month: 1, day: 1 }), 'Friday');
  assert.equal(weekday({ year: 2026, month: 6, day: 15 }), 'Monday');
  assert.equal(daysBetween({ year: 2026, month: 1, day: 1 }, { year: 2026, month: 12, day: 31 }), 364);
  assert.equal(daysBetween({ year: 2026, month: 12, day: 31 }, { year: 2026, month: 1, day: 1 }), -364);
  assert.equal(yearsBetween({ year: 1990, month: 6, day: 15 }, { year: 2026, month: 6, day: 15 }), 36);
  assert.equal(yearsBetween({ year: 1990, month: 6, day: 16 }, { year: 2026, month: 6, day: 15 }), 35, 'a birthday not yet reached');
});
