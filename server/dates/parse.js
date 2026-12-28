// Reading a date out of a sentence. Only the shapes a person writes in a question are
// accepted, and every one of them becomes { year, month, day } — no Date object, so nothing
// here can be shifted by the machine's own time zone.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

export const monthName = month => MONTHS[month - 1];
export const monthNumber = name => SHORT[String(name).toLowerCase().slice(0, 4).replace(/\.$/, '')] ?? SHORT[String(name).toLowerCase().slice(0, 3)];

/** Days since the epoch for a calendar date, without a Date object. */
export const dayNumber = ({ year, month, day }) => Math.floor(Date.UTC(year, month - 1, day) / 86400000);

/** A calendar date from a day number. */
export const fromDayNumber = number => {
  const date = new Date(number * 86400000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

export const valid = date => date && date.year >= 1 && date.year <= 9999 && date.month >= 1 && date.month <= 12 && date.day >= 1 && date.day <= 31
  // Reject a day the month does not have (31 February) by round-tripping through UTC.
  && fromDayNumber(dayNumber(date)).day === date.day
  && fromDayNumber(dayNumber(date)).month === date.month;

/**
 * @param {string} text a date written the way people write dates
 * @param {{ year: number }} [fallback] the year to assume when none is given
 * @returns {{ year: number, month: number, day: number }|undefined}
 */
export function parseDate(text, fallback) {
  const clean = String(text ?? '').trim().toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ').replace(/\bof\b/g, ' ');
  if (!clean) return undefined;
  const iso = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return check({ year: +iso[1], month: +iso[2], day: +iso[3] });
  const dayMonthYear = clean.match(/^(\d{1,2}) ([a-z]+) (\d{4})$/);
  if (dayMonthYear) return check({ year: +dayMonthYear[3], month: monthNumber(dayMonthYear[2]), day: +dayMonthYear[1] });
  const monthDayYear = clean.match(/^([a-z]+) (\d{1,2}) (\d{4})$/);
  if (monthDayYear) return check({ year: +monthDayYear[3], month: monthNumber(monthDayYear[1]), day: +monthDayYear[2] });
  const noYear = clean.match(/^(\d{1,2}) ([a-z]+)$/) ?? clean.match(/^([a-z]+) (\d{1,2})$/);
  if (noYear && fallback) {
    const month = /^\d/.test(noYear[1]) ? monthNumber(noYear[2]) : monthNumber(noYear[1]);
    const day = /^\d/.test(noYear[1]) ? +noYear[1] : +noYear[2];
    return check({ year: fallback.year, month, day });
  }
  return undefined;
}

const check = date => (valid(date) ? date : undefined);

/** "31 December 2026" — how the answer says it. */
export const formatDate = ({ year, month, day }) => `${day} ${monthName(month).replace(/^./, letter => letter.toUpperCase())} ${year}`;
