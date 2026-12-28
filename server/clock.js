// Local time and date, answered from the packed time zones instead of guessed by
// the model. The reference pack stores an IANA zone per city, so "what time is it
// in Tokyo" needs no network and no inference at all.

// "what time is it in Tokyo", "what's the local date in Osaka?",
// "current time in Lima", "what day is it in Cairo", "time in Berlin".
const WITH_PLACE = /^(?:what(?: s| is)? )?(?:(?:the|today s|today|current|local|exact|now) )*(time|date|day)(?: is it| is it now| is)?(?: now| right now| today)? (?:in|at|for) (?:the )?(?:city of )?(.+)$/;

// The same question without a city: only answerable when the caller knows the
// browser's zone, which is passed through from the client.
// "What is time?" is a definition question, not a clock question: without a place
// the wording has to be asking about now ("what time is it", "the date today").
const WITHOUT_PLACE = /^(?:what(?: s| is)? )?(?:(?:the|today s|today|current|local|exact) )*(time|date|day)(?: is it now| is it| is now| right now| now| today)$/;

export function parseClock(text) {
  const clean = String(text ?? '').trim().toLowerCase()
    .replace(/[?!.;,]+$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[’']s\b/g, ' s');
  const withPlace = clean.match(WITH_PLACE);
  if (withPlace) {
    const place = withPlace[2].trim();
    return place && place.length <= 60 ? { kind: withPlace[1], place } : undefined;
  }
  const plain = clean.match(WITHOUT_PLACE);
  return plain ? { kind: plain[1] } : undefined;
}

export function validZone(zone) {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\/-]{0,63}$/.test(zone)) return '';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return zone;
  } catch {
    return '';
  }
}

// "what time zone is Tokyo in", "what is the time zone of Tokyo", "Tokyo's time zone".
const ZONE = [
  /^(?:what|which) (?:time ?zone|tz)(?: is| are| does| do)? (.+?)(?: in| on| use| have)?$/,
  /^(?:what|which) is the (?:time ?zone|tz) (?:of|for|in) (.+)$/,
  /^(?:what|which) is (.+?) (?:time ?zone|tz)$/,
];

export function parseZone(text) {
  const clean = String(text ?? '').trim().toLowerCase().replace(/[?!.;]+$/, '').replace(/\s+/g, ' ')
    .replace(/[’']s\b/g, ' s');
  for (const pattern of ZONE) {
    const match = clean.match(pattern);
    const place = match?.[1].trim();
    if (place && place.length <= 60) return place;
  }
  return '';
}

const whereOf = (place, country) => (country ? `${place.name}, the capital of ${country}` : [place.name, place.region, place.country].filter(Boolean).join(', '));

/** The IANA zone behind "what time zone is Tokyo in", for a city or a country. */
export function zoneFor(text, findPlace, now = new Date(), capitalOf) {
  const name = parseZone(text);
  if (!name) return;
  const { place, country } = locate(name, findPlace, capitalOf);
  if (!validZone(place?.tz)) return;
  const described = describe(place.tz, now);
  if (!described) return;
  const where = whereOf(place, country);
  return {
    answer: `${where} is on **${place.tz}** (${described.offset}).`,
    context: `${where}: time zone ${place.tz}, offset ${described.offset} on ${described.date}.`,
    label: 'IANA time zone data',
  };
}

const part = (format, at, type) => format.formatToParts(at).find(item => item.type === type)?.value ?? '';

function describe(zone, now) {
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) return;
  try {
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const offset = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' });
    return {
      time: clock.format(at),
      date: day.format(at),
      weekday: part(day, at, 'weekday'),
      offset: part(offset, at, 'timeZoneName'),
    };
  } catch {
    return;
  }
}

// A country has no single clock, but its capital's is the one people mean — and the
// answer names the city, so it stays exactly true for a country with several zones.
// A country named outright wins over a fuzzily similar city ("Kenya" → not Kenda).
function locate(name, findPlace, capitalOf) {
  const capital = capitalOf?.(name, true);
  if (capital) {
    const found = findPlace(capital.capital);
    const place = Array.isArray(found) ? found[0] : found;
    if (place?.tz) return { place, country: capital.country };
  }
  const found = findPlace(name);
  const place = Array.isArray(found) ? found[0] : found;
  if (place?.tz) return { place };
  const near = capitalOf?.(name);
  if (near) {
    const again = findPlace(near.capital);
    const city = Array.isArray(again) ? again[0] : again;
    if (city?.tz) return { place: city, country: near.country };
  }
  return {};
}

/**
 * @param {string} text   the user's message
 * @param {(name: string) => any} findPlace  returns the packed place record(s) for a name
 * @param {Date} now
 * @param {string} zone   the caller's IANA zone, used when no city is named
 * @param {(name: string) => any} [capitalOf]  returns { country, capital } for a country name
 */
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
