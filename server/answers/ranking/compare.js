// "Is Kenya bigger than Uganda" and "which is bigger, Nairobi or Mombasa": two rows, one
// comparison, and the numbers on both sides so the answer can be checked.
import { lookup as packLookup } from '../../pack/index.js';
import { commas } from '../profile/country.js';

const SOURCE = { label: 'World Countries', link: 'https://github.com/mledoze/countries' };
const GEONAMES = { label: 'GeoNames', link: 'https://www.geonames.org/' };
const BIG = '(?:bigger|larger|smaller)';

const PATTERNS = [
  new RegExp(`^is (?:the )?(.+?) ${BIG} than (?:the )?(.+)$`),
  new RegExp(`^which is ${BIG},? (?:the )?(.+?) or (?:the )?(.+)$`),
  new RegExp(`^which (?:country|city|place) is ${BIG},? (?:the )?(.+?) or (?:the )?(.+)$`),
];

export const SHAPES = PATTERNS;

const shown = name => name.replace(/^the /, '');
const bigger = q => !/smaller/.test(q);

export function compare(q, lookup = packLookup) {
  for (const pattern of PATTERNS) {
    const match = q.match(pattern);
    if (!match) continue;
    const [, first, second] = match;
    const a = lookup('country', first);
    const b = lookup('country', second);
    if (a?.area && b?.area) {
      const leader = a.area >= b.area ? a : b;
      const order = bigger(q) ? leader : leader === a ? b : a;
      return {
        answer: `${shown(order.name)} is **${order === a ? (bigger(q) ? 'bigger' : 'smaller') : (bigger(q) ? 'bigger' : 'smaller')}** than ${shown(order === a ? b.name : a.name)}: ${commas(order.area)} km² against ${commas(order === a ? b.area : a.area)} km².`,
        ...SOURCE,
      };
    }
    // Cities compare by population, which is the only size the pack holds for them.
    const placeA = lookup('place', first)?.[0];
    const placeB = lookup('place', second)?.[0];
    if (!placeA?.population || !placeB?.population) return undefined;
    const lead = placeA.population >= placeB.population ? placeA : placeB;
    const trail = lead === placeA ? placeB : placeA;
    return {
      answer: `${lead.name} is **bigger** than ${trail.name}: ${commas(lead.population)} people against ${commas(trail.population)}.`,
      ...GEONAMES,
    };
  }
  return undefined;
}
