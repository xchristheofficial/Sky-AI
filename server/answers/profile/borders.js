// "What countries border Kenya?" and "does Kenya border Tanzania?" — the adjacency list
// world-countries publishes, resolved to names at build time.
import { lookup as packLookup } from '../../pack/index.js';
import { SOURCE, join, title } from './country.js';

const LIST = [
  /^(?:what|which) countries (?:border|borders|are next to|share a border with) (?:the )?(.+)$/,
  /^which countries does (?:the )?(.+?) border$/,
  /^(?:what|which) countries are (?:bordering|adjacent to) (?:the )?(.+)$/,
  /^(?:who|what) borders (?:the )?(.+)$/,
  /^the (?:neighbou?rs|bordering countries) of (?:the )?(.+)$/,
  /^neighbou?rs of (?:the )?(.+)$/,
];

const COUNT = [
  /^how many (?:countries|neighbou?rs) (?:does|do) (?:the )?(.+?) (?:border|have)$/,
  /^how many countries border (?:the )?(.+)$/,
];

const PAIR = /^does (?:the )?(.+?) (?:border|share a border with) (?:the )?(.+)$/;

export const SHAPES = [...LIST, ...COUNT, PAIR];

export function borders(q, lookup = packLookup) {
  const pair = q.match(PAIR);
  if (pair) {
    const country = lookup('country', pair[1]);
    if (!country?.borders) return undefined;
    const neighbours = country.borders;
    // An island's answer does not depend on the other country being in the pack.
    if (!neighbours.length) {
      const names = lookup('country', pair[2])?.name ?? pair[2];
      return { answer: `No — ${country.name} has **no land borders**, so it does not border ${names.replace(/^the /, '')}.`, ...SOURCE };
    }
    const other = lookup('country', pair[2]);
    if (!other) return undefined;
    const answer = neighbours.includes(other.name.replace(/^the /, '')) || neighbours.some(name => other.name.endsWith(name))
      ? `Yes — **${other.name.replace(/^the /, '')}** is one of ${title(country)}'s ${neighbours.length} neighbours.`
      : `No. ${title(country)} does not border ${other.name.replace(/^the /, '')}; its neighbours are ${join(neighbours)}.`;
    return { answer, ...SOURCE };
  }
  for (const shape of COUNT) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.borders) return undefined;
    return {
      answer: country.borders.length
        ? `**${country.borders.length}** countries border ${country.name.replace(/^the /, '')}: ${join(country.borders)}.`
        : `${title(country)} has **no land borders**.`,
      ...SOURCE,
    };
  }
  for (const shape of LIST) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.borders) return undefined;
    return {
      answer: country.borders.length
        ? `${title(country)} borders **${join(country.borders)}**.`
        : `${title(country)} has **no land borders** — it is surrounded by water.`,
      ...SOURCE,
    };
  }
  return undefined;
}
