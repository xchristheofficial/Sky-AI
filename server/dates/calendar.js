// Calendar arithmetic that cannot be moved by the machine's own clock: "today" is today in
// the caller's zone, and every step after that is counted in whole days.
import { dayNumber, fromDayNumber } from './parse.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// One formatter per zone, built once: constructing an Intl.DateTimeFormat costs about a
// millisecond, which is the whole budget for an exact answer.
const FORMATTERS = new Map();
const formatter = zone => {
  if (!FORMATTERS.has(zone)) {
    try {
      FORMATTERS.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
    } catch {
      FORMATTERS.set(zone, null);
    }
  }
  return FORMATTERS.get(zone);
};

/** The date it is for the caller, in their zone. Falls back to UTC when the zone is unknown. */
export function today(now = new Date(), zone = '') {
  const at = Number.isFinite(now?.getTime?.()) ? now : new Date();
  const zoned = zone ? formatter(zone) : null;
  if (zoned) {
    {
      const parts = zoned.formatToParts(at);
      const value = Object.fromEntries(parts.map(part => [part.type, part.value]));
      return { year: Number(value.year), month: Number(value.month), day: Number(value.day) };
    }
  }
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate() };
}

export const addDays = (date, days) => fromDayNumber(dayNumber(date) + days);

/** Adding months keeps the day where the month has it, and clamps at the end otherwise. */
export function addMonths(date, months) {
  const total = (date.year * 12 + (date.month - 1)) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12 + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(date.day, lastDay) };
}

export function addYears(date, years) {
  const year = date.year + years;
  const month = date.month;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, day: Math.min(date.day, lastDay) };
}

/** 0 is Sunday, which is what `getUTCDay` gives and what the weekday table is built on. */
export const weekday = date => WEEKDAYS[new Date(dayNumber(date) * 86400000).getUTCDay()];

export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

/** A year is a leap year by the Gregorian rule: divisible by 4, not by 100 unless by 400. */
export const isLeapYear = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Day 0 of the next month is the last day of this one. */
export const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Whole years from one date to another, counting a birthday that has not happened yet. */
export function yearsBetween(from, to) {
  let years = to.year - from.year;
  if (to.month < from.month || (to.month === from.month && to.day < from.day)) years--;
  return years;
}
