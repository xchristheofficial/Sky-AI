// "How big is Kenya?" — the land area, which countries-list does not carry and world-countries
// does. Population is deliberately not answered: no source in the pack holds it.
import { lookup as packLookup } from '../../pack/index.js';
import { SOURCE, commas, title } from './country.js';

export const SHAPES = [
  /^(?:what|which) is the (?:land )?(?:area|size) of (?:the )?(.+)$/,
  /^how (?:big|large) is (?:the )?(?!city )(.+)$/,
  /^(?:the )?(?:land )?(?:area|size) of (?:the )?(.+)$/,
];

export function areaOf(q, lookup = packLookup) {
  for (const shape of SHAPES) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.area) return undefined;
    return { answer: `${title(country)} covers **${commas(country.area)} km²**.`, ...SOURCE };
  }
  return undefined;
}
