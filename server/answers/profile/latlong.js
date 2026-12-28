// Where a place is, in degrees: "the latitude of Kenya", "the longitude of Nairobi". The
// places in the gazetteer carry precise coordinates; a country carries one rough point, so it
// is given as "about" and never to two decimals.
import { lookup as packLookup } from '../../pack/index.js';
import { SOURCE, degrees } from './country.js';

const GEO = { label: 'GeoNames', link: 'https://www.geonames.org/' };

export const SHAPES = [
  /^(?:what|which) (?:is|are) (?:the )?(?:lat(?:itude)?(?: (?:and|,|&) long(?:itude)?)?|long(?:itude)?) (?:of|for) (?:the )?(.+)$/,
  /^(?:what|which) (?:is|are) (?:the )?(?:coordinates?|gps coordinates?) (?:of|for) (?:the )?(.+)$/,
  /^(.+?) s (?:lat(?:itude)?|long(?:itude)?|coordinates?)$/,
];

/** Which half of the pair was asked for. "Coordinates" alone means both. */
const asked = q => {
  const lat = /\blat(?:itude)?\b/.test(q);
  const lon = /\blong(?:itude)?\b/.test(q);
  const both = !lat && !lon;
  return { lat: lat || both, lon: lon || both };
};

/**
 * @param {string} q cleaned question
 * @param {(type: string, term: string) => any} lookup
 */
export function latlong(q, lookup = packLookup) {
  const wanted = asked(q);
  for (const shape of SHAPES) {
    const match = q.match(shape);
    if (!match) continue;
    const subject = match[1]?.trim();
    if (!subject) continue;

    const country = lookup('country', subject);
    if (country?.at?.length === 2) {
      const [lat, lon] = country.at.map(Number);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
      const where = degrees(lat, 'N', 'S');
      const along = degrees(lon, 'E', 'W');
      return { answer: sentence(title(country.name), asked(q), where, along, true), ...SOURCE };
    }
    const place = lookup('place', subject)?.[0];
    if (place && Number.isFinite(place.lat) && Number.isFinite(place.lon)) {
      const where = degrees(place.lat, 'N', 'S');
      const along = degrees(place.lon, 'E', 'W');
      // "the coordinates of Nairobi" is geography's question, and geography answers it with
      // the country and continent too. This reader only takes the half it was asked for.
      if (!/\blat(?:itude)?\b|\blong(?:itude)?\b|\blat\b|\blon\b|\bgps\b/.test(q)) return undefined;
      return { answer: sentence(`${place.name}, ${place.country}`, wanted, where, along, false), ...GEO };
    }
    return undefined;
  }
  return undefined;
}

const title = name => name.replace(/^the /, 'The ');

function sentence(who, wanted, where, along, rough) {
  const about = rough ? 'about ' : '';
  if (wanted.lat && wanted.lon) return `${who} is at ${about}**${where}, ${along}**.`;
  if (wanted.lat) return `${who} is at ${about}**${where}** latitude (longitude ${along}).`;
  return `${who} is at ${about}**${along}** longitude (latitude ${where}).`;
}
