// Calendar arithmetic, answered exactly instead of predicted. Only unambiguous dates
// are accepted: ISO (2027-03-01) or a written-out day with the month name, so
// 03/04/2027 never silently becomes March or April depending on where the reader lives.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAY = 86_400_000;

const full = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });

// Every date is handled at UTC midnight and every difference is a whole number of
// days, so a daylight-saving change cannot add or drop one.
const utc = (year: number, month: number, day: number) => {
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date : undefined;
};

function read(source: string) {
  const text = source.trim().toLowerCase().replace(/,$/, '').replace(/\s+/g, ' ');
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return utc(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const dayFirst = text.match(/^(\d{1,2})\.? ([a-z]+)\.? (\d{4})$/);
  if (dayFirst) {
    const month = MONTHS.indexOf(dayFirst[2]);
    return month < 0 ? undefined : utc(Number(dayFirst[3]), month, Number(dayFirst[1]));
  }
  const monthFirst = text.match(/^([a-z]+)\.? (\d{1,2}),? (\d{4})$/);
  if (monthFirst) {
    const month = MONTHS.indexOf(monthFirst[1]);
    return month < 0 ? undefined : utc(Number(monthFirst[3]), month, Number(monthFirst[2]));
  }
}

const today = (now: Date) => new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
const count = (days: number) => `${Math.abs(days).toLocaleString('en-US')} ${Math.abs(days) === 1 ? 'day' : 'days'}`;

/**
 * @param text the user's message
 * @param now  the clock to measure from (real in the app, fixed in tests)
 */
export function dateMath(text: string, now = new Date()) {
  const q = String(text ?? '').trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');

  const between = q.match(/^(?:how many|how much|what is the number of)? ?days? (?:are there )?(?:between|from) (.+?) (?:and|to) (.+)$/i);
  if (between) {
    const from = read(between[1]);
    const to = read(between[2]);
    if (!from || !to) return;
    const days = Math.round((to.getTime() - from.getTime()) / DAY);
    if (days === 0) return `**${full.format(from)}** and **${full.format(to)}** are the same day.`;
    const [earlier, later] = days > 0 ? [from, to] : [to, from];
    return `${full.format(earlier)} to ${full.format(later)} is **${count(days)}** (${Math.abs(days) === 1 ? 'a single day' : 'counting the difference'}, not both end dates).`;
  }

  const until = q.match(/^(?:how many|how much)? ?days? (?:are there )?(?:until|till|to|before|after|since) (today|now|.+)$/i);
  if (until) {
    const target = /^(?:today|now)$/i.test(until[1]) ? today(now) : read(until[1]);
    if (!target) return;
    const days = Math.round((target.getTime() - today(now).getTime()) / DAY);
    const since = /\b(?:after|since)\b/i.test(q) && days <= 0;
    if (days === 0) return `That is **today**, ${full.format(target)}.`;
    if (days > 0) return `**${count(days)}** until ${full.format(target)} (from today, ${full.format(today(now))}).`;
    return since
      ? `**${count(days)}** since ${full.format(target)}.`
      : `${full.format(target)} was **${count(days)}** ago (today is ${full.format(today(now))}).`;
  }

  const ago = q.match(/^(?:what (?:date|day) was it )?(\d{1,5}) days? ago$/i);
  if (ago) {
    const many = Number(ago[1]);
    if (!Number.isSafeInteger(many) || many > 36500) return;
    const when = new Date(today(now).getTime() - many * DAY);
    return `${count(many)} ago was **${full.format(when)}** (today is ${full.format(today(now))}).`;
  }

  const offset = q.match(/^(?:what (?:date|day) (?:is|was|will it be) )?(\d{1,5}) days? (from|after|before) (today|now|.+?)(?: be)?$/i)
    ?? q.match(/^(\d{1,5}) days? (from|after|before) (today|now)$/i);
  if (offset) {
    const base = /^(?:today|now)$/i.test(offset[3]) ? today(now) : read(offset[3]);
    if (!base) return;
    const many = Number(offset[1]);
    if (!Number.isSafeInteger(many) || many > 36500) return;
    const sign = /^before$/i.test(offset[2]) ? -1 : 1;
    const when = new Date(base.getTime() + sign * many * DAY);
    return `${count(many)} ${sign > 0 ? 'from' : 'before'} ${full.format(base)} is **${full.format(when)}**.`;
  }
}
