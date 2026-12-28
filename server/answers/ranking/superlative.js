// "The largest country", "the biggest city in Kenya", "the smallest country in Europe" —
// answered from the precomputed ranking rows, because a superlative has no term to look up.
import { lookup as packLookup } from '../../pack/index.js';
import { commas } from '../profile/country.js';

const SOURCE = { label: 'World Countries', link: 'https://github.com/mledoze/countries' };
const GEONAMES = { label: 'GeoNames', link: 'https://www.geonames.org/' };

const SIZE = '(?:largest|biggest|smallest|tiniest)';
const COUNTRY = [
  new RegExp(`^(?:what|which) is (?:the )?${SIZE} country(?: in the world)?(?: by (?:area|size))?$`),
  new RegExp(`^(?:what|which) is (?:the )?${SIZE} country (?:by (?:area|size) )?in (.+)$`),
  new RegExp(`^(?:the )?${SIZE} country(?: in the world)?$`),
];
const CITY = [
  /^(?:what|which) is (?:the )?(?:largest|biggest|most populous) city in (?:the world|the globe)$/,
  /^(?:what|which) is (?:the )?(?:largest|biggest|most populous) city in (.+)$/,
  /^(?:what|which) is (?:the )?(?:largest|biggest|most populous) (?:city|town) (?:of|in) (.+)$/,
];

export const SHAPES = [...COUNTRY, ...CITY];

const smallest = q => /smallest|tiniest/.test(q);
const rank = (lookup, key) => lookup('ranking', key);
const shown = name => name.replace(/^the /, '').replace(/^./, letter => letter.toUpperCase());

export function superlative(q, lookup = packLookup) {
  for (const pattern of COUNTRY) {
    const match = q.match(pattern);
    if (!match) continue;
    const continent = match[1]?.trim();
    const value = smallest(q)
      ? rank(lookup, 'country area smallest')
      : continent ? rank(lookup, `country area ${continent}`) : rank(lookup, 'country area');
    // A continent the pack does not rank is not a continent: stay silent.
    if (!value?.list?.length) return undefined;
    const [first, second] = value.list;
    if (!first) return undefined;
    const where = continent ? ` in ${shown(continent)}` : '';
    const runnerUp = second ? ` ${shown(second.name)} is next at ${commas(second.area)} km².` : '';
    return {
      answer: `The ${smallest(q) ? 'smallest' : 'largest'} country${where} by area is **${shown(first.name)}**, at ${commas(first.area)} km².${runnerUp}`,
      ...SOURCE,
    };
  }
  for (const pattern of CITY) {
    const match = q.match(pattern);
    if (!match) continue;
    const subject = match[1]?.trim();
    const world = /^the (?:world|globe)$/.test(subject ?? '') || !subject;
    const value = world ? rank(lookup, 'city population') : rank(lookup, `city ${subject}`);
    if (!value?.list?.length) return undefined;
    const [first] = value.list;
    return {
      answer: `The most populous city${world ? ' in the world' : ` in ${shown(value.country ?? subject)}`} is **${first.name}**, with ${commas(first.population)} people.`,
      ...GEONAMES,
    };
  }
  return undefined;
}
