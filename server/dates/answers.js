// The date questions a person actually asks: how long until something, what date a count of
// days lands on, which weekday it is, and how old someone born on a date is.
import { formatDate, monthNumber, parseDate } from './parse.js';
import { addDays, addMonths, addYears, daysBetween, daysInMonth, isLeapYear, today, weekday, yearsBetween } from './calendar.js';

const SOURCE = { label: 'Calendar', link: 'https://en.wikipedia.org/wiki/Gregorian_calendar' };
// "February", "feb", "Feb." — the month names a person types, in one pattern.
const MONTH_NAMES = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec\\.?'
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// The days with a fixed date, so "how many days until Christmas" needs no pack: the next one
// is this year's if it has not passed, and next year's if it has.
const NAMED = {
  christmas: [12, 25], 'christmas day': [12, 25], xmas: [12, 25],
  'new year': [1, 1], 'new years day': [1, 1], "new year's day": [1, 1], 'new year day': [1, 1],
  halloween: [10, 31], 'valentines day': [2, 14], "valentine's day": [2, 14],
};

const AMOUNT = '(\\d{1,4})\\s*(days?|weeks?|months?|years?)';
const DATE = '(.+?)';

function shift(date, amount, unit) {
  const count = Number(amount);
  if (!Number.isFinite(count)) return undefined;
  if (/day/.test(unit)) return addDays(date, count);
  if (/week/.test(unit)) return addDays(date, count * 7);
  if (/month/.test(unit)) return addMonths(date, count);
  return addYears(date, count);
}

/**
 * @param {string} text the user's question (folded or not)
 * @param {{ now?: Date, zone?: string }} context
 */
export function dateAnswer(text, { now = new Date(), zone = '' } = {}) {
  const q = String(text ?? '').trim().replace(/[?\s]+$/, '');
  // The date is only worked out when a shape has matched: most questions are not about
  // dates, and reading the calendar costs more than every regex here put together.
  let calendar;
  const calendarOf = () => (calendar ??= today(now, zone));

  // "how many days in February 2028" and "is 2028 a leap year" need no today at all.
  const monthDays = q.match(new RegExp(`^how many days (?:are |does )?(?:there )?(?:in|has|does) (?:the month of )?(${MONTH_NAMES})(?: of| in)?(?: (\\d{4}))?(?: have)?$`, 'i'));
  if (monthDays) {
    const month = monthNumber(monthDays[1]);
    if (!month) return undefined;
    const named = formatDate({ year: 2000, month, day: 1 }).replace(/^1 | 2000$/g, '');
    const days = monthDays[2]
      ? `**${plural(daysInMonth(Number(monthDays[2]), month), 'day', 'days')}** in ${monthDays[2]}.`
      : `**${plural(daysInMonth(calendarOf().year, month), 'day', 'days')}** this year (${calendarOf().year}).`;
    return { answer: `${named} has ${days}`, ...SOURCE };
  }
  const yearDays = q.match(/^how many days (?:are |does )?(?:there )?(?:in|has|does) (?:the year )?((?:1|2)\d{3})(?: have)?$/i);
  if (yearDays) {
    const year = Number(yearDays[1]);
    return { answer: `${year} has **${plural(isLeapYear(year) ? 366 : 365, 'day', 'days')}**${isLeapYear(year) ? ' — it is a leap year.' : '.'}`, ...SOURCE };
  }
  const leap = q.match(/^is ((?:1|2)\d{3}) a leap year$/i);
  if (leap) {
    const year = Number(leap[1]);
    return { answer: `**${year} is ${isLeapYear(year) ? '' : 'not '}a leap year.**${isLeapYear(year) ? ` It has 366 days, and February has 29.` : ' It has 365 days, and February has 28.'}`, ...SOURCE };
  }

  // "how many days until Christmas" — before the date shapes, because "christmas" is not a
  // date parseDate knows.
  const named = q.match(/^how many (days|weeks) (?:until|till|to|before) (?:next |this )?(?:the )?(.+?)(?: (\d{4}))?$/i);
  if (named) {
    const key = named[2].toLowerCase().trim();
    const day = NAMED[key];
    if (day) {
      const todayDate = calendarOf();
      const thisYear = { year: todayDate.year, month: day[0], day: day[1] };
      const year = named[3] ? Number(named[3]) : daysBetween(todayDate, thisYear) < 0 ? todayDate.year + 1 : todayDate.year;
      const target = { year, month: day[0], day: day[1] };
      const days = daysBetween(todayDate, target);
      const label = key.replace(/\b\w/g, letter => letter.toUpperCase());
      if (days === 0) return { answer: `That is **today** — ${label}, ${formatDate(target)}.`, ...SOURCE };
      const weeks = Math.floor(days / 7);
      const spelled = /week/i.test(named[1]) ? ` (${plural(weeks, 'week', 'weeks')} and ${plural(days % 7, 'day', 'days')})` : '';
      return { answer: `There are **${plural(days, 'day', 'days')}** until ${label}${spelled}, on ${formatDate(target)}.`, ...SOURCE };
    }
  }

  // "how many days until 31 December 2026"
  const calendarNow = calendarOf();
  const until = q.match(new RegExp(`^how many (days|weeks|months|years) (?:until|till|to|before|since|after|from) ${DATE}$`, 'i'));
  if (until) {
    const target = parseDate(until[2], calendarNow);
    if (!target) return undefined;
    const direction = /until|till|to$|before/i.test(until[0].slice(0, until[0].indexOf(until[1]) + until[1].length)) ? 1 : 1;
    const back = /\b(?:since|after|from)\b/i.test(q);
    const days = back ? -daysBetween(target, calendarNow) : daysBetween(calendarNow, target);
    if (days === 0) return { answer: `That is **today**: ${formatDate(target)}.`, ...SOURCE };
    if (days < 0) return { answer: `${formatDate(target)} was **${plural(-days, 'day', 'days')} ago**.`, ...SOURCE };
    const weeks = Math.floor(days / 7);
    const across = /week/i.test(until[1]) ? ` (${plural(weeks, 'week', 'weeks')} and ${plural(days % 7, 'day', 'days')})` : '';
    return { answer: `There are **${plural(days, 'day', 'days')}** until ${formatDate(target)}${across}${direction ? '' : ''}.`, ...SOURCE };
  }

  // "how many days between 1 January 2026 and 31 December 2026"
  const between = q.match(new RegExp(`^how many (days|weeks|months|years) (?:are |is )?(?:between|from) ${DATE} and ${DATE}$`, 'i'));
  if (between) {
    const from = parseDate(between[2], calendarNow);
    const to = parseDate(between[3], calendarNow);
    if (!from || !to) return undefined;
    const days = Math.abs(daysBetween(from, to));
    const unit = between[1].toLowerCase();
    const value = /week/.test(unit) ? Math.floor(days / 7) : /month/.test(unit) ? Math.round(days / 30.44) : /year/.test(unit) ? Math.round(days / 365.25) : days;
    return { answer: `There are **${plural(value, unit.replace(/s$/, ''), unit)}** between ${formatDate(from)} and ${formatDate(to)}.`, ...SOURCE };
  }

  // "what date is 30 days after 1 January 2026" — amount, unit, direction, base.
  const shiftAfter = q.match(new RegExp(`^(?:what (?:date|day) is |what is the date )?${AMOUNT} (after|before|from) ${DATE}$`, 'i'));
  if (shiftAfter) {
    const [, amount, unit, direction, written] = shiftAfter;
    const base = /^(?:today|now|the present)$/i.test(written) ? calendarNow : parseDate(written, calendarNow);
    if (!base) return undefined;
    const landed = shift(base, /before/i.test(direction) ? `-${amount}` : amount, unit);
    if (!landed) return undefined;
    const count = plural(amount, unit.replace(/s$/, ''), unit);
    return { answer: `${count} ${direction} ${formatDate(base)} is **${formatDate(landed)}**, a ${weekday(landed)}.`, ...SOURCE };
  }

  // "what is the date in 10 days"
  const ahead = q.match(new RegExp(`^(?:what (?:date|day) (?:is it|will it be)|what is the date) in ${AMOUNT}$`, 'i'));
  if (ahead) {
    const [, amount, unit] = ahead;
    const landed = shift(calendarNow, amount, unit);
    if (!landed) return undefined;
    return { answer: `In ${plural(amount, unit.replace(/s$/, ''), unit)} it will be **${formatDate(landed)}**, a ${weekday(landed)}.`, ...SOURCE };
  }

  // "what day of the week is 1 January 2027"
  const day = q.match(new RegExp(`^(?:what|which) day (?:of the week )?(?:is|was|will be) ${DATE}$`, 'i'));
  if (day) {
    const target = /^(?:today|it)$/i.test(day[1]) ? calendarNow : parseDate(day[1], calendarNow);
    if (!target) return undefined;
    return { answer: `${formatDate(target)} is a **${weekday(target)}**.`, ...SOURCE };
  }

  // "how old is someone born on 15 June 1990"
  const age = q.match(new RegExp(`^how old (?:is|was) (?:someone|a person|somebody|he|she|they|you)? ?(?:born |who was born )?(?:on |in )?${DATE}$`, 'i'));
  if (age) {
    const born = parseDate(age[1], undefined);
    if (!born) return undefined;
    const years = yearsBetween(born, calendarNow);
    if (years < 0) return undefined;
    return { answer: `Someone born on ${formatDate(born)} is **${plural(years, 'year', 'years')} old**${years ? '' : ''}, as of ${formatDate(calendarNow)}.`, ...SOURCE };
  }

  return undefined;
}
