// The two answers this module gives: the clock in a place, and the zone a place is on.
import { validZone, describe, part } from './zones.js';
import { whereOf, locate } from './place.js';
import { parseClock, parseZone } from './ask.js';

export function clockFor(text, findPlace, now = new Date(), zone = '', capitalOf) {
  const request = parseClock(text);
  if (!request) return;
  let place;
  let country = '';
  let timeZone = '';
  if (request.place) {
    const located = locate(request.place, findPlace, capitalOf);
    place = located.place;
    country = located.country ?? '';
    timeZone = validZone(place?.tz);
    if (!timeZone) return;
  } else {
    timeZone = validZone(zone);
    if (!timeZone) return;
  }
  const described = describe(timeZone, now);
  if (!described) return;
  // "America/New_York" reads badly; the last segment is the city for every zone
  // a person is likely to hit.
  const zoneName = timeZone.split('/').at(-1).replaceAll('_', ' ');
  // "Nairobi, the capital of Kenya" says which clock this is without a stray trailing
  // clause, and reads the same for the date and the weekday answers.
  const where = place ? whereOf(place, country) : `your time zone (${zoneName})`;
  const suffix = place ? `${where} (${described.offset})` : `your time zone (${zoneName}, ${described.offset})`;
  const inWhere = place ? `in ${where}` : 'where you are';
  if (request.kind === 'date') {
    return {
      answer: `It is **${described.date}** ${inWhere} (${described.offset}).`,
      context: `${where}: ${described.date}, time zone ${timeZone}, clock ${described.time}.`,
      label: 'IANA time zone data',
    };
  }
  if (request.kind === 'day') {
    return {
      answer: `It is **${described.weekday}** ${inWhere}.`,
      context: `${where}: ${described.weekday}, ${described.date}.`,
      label: 'IANA time zone data',
    };
  }
  return {
    answer: `It is **${described.time}** in ${suffix}.`,
    context: `${where}: ${described.time} on ${described.date}, time zone ${timeZone}.`,
    label: 'IANA time zone data',
  };
}

/** The IANA zone behind "what time zone is Tokyo in", for a city or a country. */
export function zoneFor(text, findPlace, now = new Date(), capitalOf) {
  const name = parseZone(text);
  if (!name) return undefined;
  const { place, country } = locate(name, findPlace, capitalOf);
  if (!validZone(place?.tz)) return undefined;
  const described = describe(place.tz, now);
  if (!described) return undefined;
  const where = whereOf(place, country);
  // "Nairobi, the capital of Kenya, is on …" — the appositive needs its second comma;
  // "Tokyo, Japan is on …" does not.
  const stopped = where.includes('the capital of') ? `${where},` : where;
  return {
    answer: `${stopped} is on **${place.tz}** (${described.offset}).`,
    context: `${where}: time zone ${place.tz}, offset ${described.offset} on ${described.date}.`,
    label: 'IANA time zone data',
  };
}

