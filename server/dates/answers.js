// The date questions a person actually asks: how long until something, what date a count of
// days lands on, which weekday it is, and how old someone born on a date is.
import { formatDate, parseDate } from './parse.js';
import { addDays, addMonths, addYears, daysBetween, today, weekday, yearsBetween } from './calendar.js';

const SOURCE = { label: 'Calendar', link: 'https://en.wikipedia.org/wiki/Gregorian_calendar' };
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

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
  const calendarOf = () => today(now, zone);

  // "how many days until 31 December 2026"
  const calendar = calendarOf();
  const until = q.match(new RegExp(`^how many (days|weeks|months|years) (?:until|till|to|before|since|after|from) ${DATE}$`, 'i'));
  if (until) {
    const target = parseDate(until[2], calendar);
    if (!target) return undefined;
    const direction = /until|till|to$|before/i.test(until[0].slice(0, until[0].indexOf(until[1]) + until[1].length)) ? 1 : 1;
    const back = /\b(?:since|after|from)\b/i.test(q);
    const days = back ? -daysBetween(target, calendar) : daysBetween(calendar, target);
    if (days === 0) return { answer: `That is **today**: ${formatDate(target)}.`, ...SOURCE };
    if (days < 0) return { answer: `${formatDate(target)} was **${plural(-days, 'day', 'days')} ago**.`, ...SOURCE };
    const weeks = Math.floor(days / 7);
    const across = /week/i.test(until[1]) ? ` (${plural(weeks, 'week', 'weeks')} and ${plural(days % 7, 'day', 'days')})` : '';
    return { answer: `There are **${plural(days, 'day', 'days')}** until ${formatDate(target)}${across}${direction ? '' : ''}.`, ...SOURCE };
  }

  // "how many days between 1 January 2026 and 31 December 2026"
  const between = q.match(new RegExp(`^how many (days|weeks|months|years) (?:are |is )?(?:between|from) ${DATE} and ${DATE}$`, 'i'));
  if (between) {
    const from = parseDate(between[2], calendar);
    const to = parseDate(between[3], calendar);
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
    const base = /^(?:today|now|the present)$/i.test(written) ? calendar : parseDate(written, calendar);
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
    const landed = shift(calendar, amount, unit);
    if (!landed) return undefined;
    return { answer: `In ${plural(amount, unit.replace(/s$/, ''), unit)} it will be **${formatDate(landed)}**, a ${weekday(landed)}.`, ...SOURCE };
  }

  // "what day of the week is 1 January 2027"
  const day = q.match(new RegExp(`^(?:what|which) day (?:of the week )?(?:is|was|will be) ${DATE}$`, 'i'));
  if (day) {
    const target = /^(?:today|it)$/i.test(day[1]) ? calendar : parseDate(day[1], calendar);
    if (!target) return undefined;
    return { answer: `${formatDate(target)} is a **${weekday(target)}**.`, ...SOURCE };
  }

  // "how old is someone born on 15 June 1990"
  const age = q.match(new RegExp(`^how old (?:is|was) (?:someone|a person|somebody|he|she|they|you)? ?(?:born |who was born )?(?:on |in )?${DATE}$`, 'i'));
  if (age) {
    const born = parseDate(age[1], undefined);
    if (!born) return undefined;
    const years = yearsBetween(born, calendar);
    if (years < 0) return undefined;
    return { answer: `Someone born on ${formatDate(born)} is **${plural(years, 'year', 'years')} old**${years ? '' : ''}, as of ${formatDate(calendar)}.`, ...SOURCE };
  }

  return undefined;
}
