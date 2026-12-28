// Airports: the three letters on a boarding pass, the city they serve, and who flies there.
//
// The pack holds every airport with an IATA code, keyed three ways — by code, by name and by
// city — so "what airport is MBA", "Heathrow" and "airport code for Mombasa" are the same
// lookup. A city with several airports answers with the list, because that is the honest
// shape of the question; the count of a country's airports is the count this dataset lists.
import { lookup as packLookup } from '../pack/index.js';

const SOURCE = { label: 'OpenFlights airports', link: 'https://openflights.org/data.html' };

/** A city first, then an airport name, then a country list: the order that cannot mistake
 *  London Airport in Ontario for London. */
const bag = (said, lookup) => lookup('airport', `city ${said}`) ?? lookup('airport', said) ?? undefined;

/** Where the code ends and the subject begins, in every way people phrase it. */
const ASKS_FOR_CODE = [
  /^(?:what|which) (?:is|are) (?:the )?airport (?:code|abbreviation|letters?) (?:for|of|in) (?:the )?(?:city of )?(.+)$/,
  /^(?:what|which) (?:is|are) (?:the )?iata (?:airport )?code (?:for|of) (?:the )?(.+)$/,
  /^(?:what|which) code (?:is|does) (?:the )?(.+?) (?:airport )?(?:have|use|go by)$/,
  /^(?:the )?airport code (?:for|of) (?:the )?(.+)$/,
  /^(.+?) airport code$/,
];

/** The other direction: a code, or a name, given and explained. */
const ASKS_ABOUT_A_CODE = [
  /^(?:what|which) airport (?:is|has|uses|does) (?:the )?(?:code )?([a-z]{3})$/,
  /^(?:what|which) airport (?:is|has|uses|does) ([a-z]{3})(?: stand for)?$/,
  /^(?:what|where) (?:is|does) ([a-z]{3}) (?:airport|stand for|mean)$/,
  /^(?:what|which) (?:is|was) the ([a-z]{3}) airport$/,
  /^(?:where does|where do) ([a-z]{3}) (?:fly|land|take you)$/,
];

/** "What airport is Heathrow", "which airport serves Mombasa" — a name or a city, not a code. */
const ASKS_ABOUT = [
  /^(?:what|which) airport (?:is|was|serves?|covers?) (?:called |known as |named )?(.+)$/,
  /^(?:what|which) airports? (?:serve|serves|is near|are near) (?:the )?(.+)$/,
  /^(?:where|what) is the ([a-z]+) airport$/,
];

const AIRPORTS_IN = [
  /^(?:what|which) airports? (?:are|is|serve|serves|exists?)? ?(?:there )?(?:in|for|of|near|serving) (?:the )?(?:country of )?(.+)$/,
  /^(?:how many) airports? (?:are there )?(?:in|does) (?:the )?(.+?)(?: have)?$/,
  /^list (?:the )?airports? (?:in|of) (?:the )?(.+)$/,
  // "airports in Kenya" is a noun phrase, not a question, and it is how people type it.
  /^airports? (?:in|of|near|serving) (?:the )?(.+)$/,
];

/** Every shape this reader answers, so a noun phrase without a question word still counts as
 *  a question ("airports in the united states" is five words and asks one). */
export const SHAPES = [...ASKS_FOR_CODE, ...ASKS_ABOUT_A_CODE, ...ASKS_ABOUT, ...AIRPORTS_IN];

const article = name => (/^(?:United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Seychelles|Solomon|Central African|Dominican|Democratic|Ivory Coast|Congo|United Arab|Czech|Former)/.test(name) ? `the ${name}` : name);

const one = airport => ({
  answer: `**${airport.iata}** is ${airport.name}${airport.city ? `, serving ${airport.city}` : ''}${airport.country ? `, ${article(airport.country)}` : ''}.`,
  ...SOURCE,
});

const named = (term, airport) => ({
  answer: `The airport code for ${term} is **${airport.iata}**, ${airport.name}${airport.city && !new RegExp(airport.city, 'i').test(airport.name) ? ` in ${airport.city}` : ''}.`,
  ...SOURCE,
});

const listOf = (place, record) => {
  // The same name in two countries is two answers. "London" lists London, England and says
  // separately that one airport is London, Kentucky — instead of mixing them into one list.
  const byCountry = new Map();
  for (const airport of record.airports) {
    const country = airport.country || '';
    const list = byCountry.get(country) ?? [];
    list.push(airport);
    byCountry.set(country, list);
  }
  const groups = [...byCountry].sort((a, b) => b[1].length - a[1].length);
  const show = list => list.slice(0, 6).map(airport => `**${airport.iata}** (${airport.name.replace(/\s+Airport$/i, '')})`);
  const total = record.airports.length;
  if (groups.length === 1) {
    const names = show(groups[0][1]);
    return {
      answer: `${place} is served by ${total} airport${total === 1 ? '' : 's'} with an IATA code: ${names.join(', ')}${total > 6 ? `, and ${total - 6} more` : ''}.`,
      ...SOURCE,
    };
  }
  const parts = groups.map(([country, list]) => `${show(list).join(', ')}${list.length > 6 ? `, and ${list.length - 6} more` : ''} in ${article(country) || 'an unnamed country'}`);
  return {
    answer: `${place} is served by ${total} airports with an IATA code, across ${groups.length} countries: ${parts.join('; ')}.`,
    ...SOURCE,
  };
};

export function airports(q, lookup = packLookup) {
  for (const shape of ASKS_ABOUT_A_CODE) {
    const match = q.match(shape);
    if (!match) continue;
    const record = lookup('airport', match[1].trim(), true);
    if (record?.iata) return one(record);
  }

  for (const shape of ASKS_FOR_CODE) {
    const match = q.match(shape);
    if (!match) continue;
    const said = match[1].trim().replace(/[?.]+$/, '');
    // An airport name answers with the airport, a city with its list, and a code with itself.
    if (/^[a-z]{3}$/.test(said)) {
      const record = lookup('airport', said, true);
      if (record?.iata) return one(record);
    }
    const record = bag(said, lookup);
    if (record?.airports?.length) return listOf(said.replace(/^./, letter => letter.toUpperCase()), record);
    if (record?.iata) return named(said.replace(/^./, letter => letter.toUpperCase()), record);
  }

  for (const shape of ASKS_ABOUT) {
    const match = q.match(shape);
    if (!match) continue;
    const said = match[1].trim().replace(/[?.]+$/, '');
    const record = lookup('airport', said);
    if (record?.iata) return one(record);
    if (record?.airports?.length) return listOf(said.replace(/^./, letter => letter.toUpperCase()), record);
  }

  for (const shape of AIRPORTS_IN) {
    const match = q.match(shape);
    if (!match) continue;
    const place = match[1].trim().replace(/[?.]+$/, '');
    const record = lookup('airport', `country ${place}`) ?? lookup('airport', `country ${place.replace(/^the /, '')}`);
    if (!record?.airports?.length) continue;
    const named = record.airports.slice(0, 6).map(airport => `**${airport.iata}** (${airport.city || airport.name})`);
    const asked = /^how many/.test(q);
    return {
      answer: asked
        ? `The pack lists **${record.count} airport${record.count === 1 ? '' : 's'}** with an IATA code in ${article(record.country)}: ${named.join(', ')}${record.count > 6 ? `, and ${record.count - 6} more` : ''}.`
        : `Airports with an IATA code in ${article(record.country)} include ${named.join(', ')}${record.count > 6 ? `, and ${record.count - 6} more` : ''}.`,
      ...SOURCE,
    };
  }
  return undefined;
}
