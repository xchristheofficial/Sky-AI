// Capital, currency and continent for a country; location for a city.
import { lookup as packLookup } from '../pack/index.js';
import { disambiguate } from '../swarm/places.js';

/** How much bigger the best-known place must be than its namesake to answer directly. */
const DOMINANCE = 8;

const where = place => [place.region, place.country].filter(Boolean).join(', ');

export function geography(q, lookup = packLookup) {
  q = q.replace(/^(?:what is )?(?:the name of )?(.+) s (capital|currency|continent)$/, '$2 of $1')
    .replace(/^(?:what|which) currency (?:do|does) (.+) use$/, 'currency of $1');
  const field = q.match(/^(?:(?:what|where|which)(?: city)? is )?(?:the )?(capital(?: city)?|currency|continent) (?:of|for|in) (?:the )?(.+)$/);
  const location = q.match(/^(?:where is|(?:what|which) (?:country|continent) is|(?:what (?:is|are) )?(?:the )?(?:coordinates|location) of) (?:the )?(?:city of )?(.+?)(?: located)?(?: in)?$/);
  if (!field && !location) return undefined;
  const name = field?.[2] ?? location[1];
  const country = lookup('country', name);
  if (country) {
    const title = country.name.replace(/^the /, 'The ');
    let answer;
    if (!field || field[1] === 'continent') {
      if (!country.continent || /coordinates/.test(q)) return undefined;
      answer = `${title} is in **${country.continent}**.`;
    } else if (field[1].startsWith('capital') && country.capital) {
      answer = `The capital of ${country.name} is **${country.capital}**${country.capital.endsWith('.') ? '' : '.'}`;
    } else if (field[1] === 'currency' && country.currency) {
      answer = `${title} uses the **${country.currency}**.`;
    }
    if (answer) return { answer, label: 'Countries List', link: 'https://github.com/annexare/Countries' };
  }
  if (!location || name.length < 3) return undefined;
  const places = lookup('place', name) ?? lookup('place', `${name} city`);
  if (!places) return undefined;
  const [place, next] = places;
  // A town named Earth or Mars is not usually the subject of "Where is Earth?". A city of
  // millions that shares its name with a state is: "Where is New York?" means the city.
  // Exact only: a fuzzy match used to let a typo of "Alger" veto the town of Algés, so a
  // real city went unanswered because it looked like a misspelled word.
  const meanings = lookup('word', name, true);
  const famous = (place.population ?? 0) >= 1000000;
  if (!famous && meanings && !q.includes('city of ') && !meanings.some(s => /\b(?:city|capital|town|village|port|municipality|seaport|resort|metropolis|borough|suburb)\b/i.test(s.definition))) return undefined;
  // Only ask which one was meant when the biggest match is not clearly the one people
  // mean: Austin, Texas outranks Austin, Minnesota by a wide margin.
  const comparable = next && !(place.population && next.population && place.population >= next.population * DOMINANCE);
  if (comparable) {
    // Which one was meant is a question the reader can answer in one word, so the candidates
    // carry the facts that tell them apart rather than a bare region name.
    return { answer: disambiguate(places).answer, label: 'GeoNames', link: 'https://www.geonames.org/' };
  }
  const coords = /coordinates/.test(q) ? ` Its coordinates are about ${Math.abs(place.lat)}° ${place.lat < 0 ? 'S' : 'N'}, ${Math.abs(place.lon)}° ${place.lon < 0 ? 'W' : 'E'}.` : '';
  return {
    answer: `${place.name} is in **${where(place)}**${place.continent ? `, in ${place.continent}` : ''}.${coords}`,
    label: 'GeoNames',
    link: `https://www.geonames.org/${place.id}/`,
  };
}
