// "How many countries are there", "how many are landlocked", "how many are in Africa" —
// counts that the ranking rows carry, because a count cannot be looked up by name.
import { lookup as packLookup } from '../../pack/index.js';
import { commas } from '../profile/country.js';

const SOURCE = { label: 'World Countries', link: 'https://github.com/mledoze/countries' };
const shown = name => name.replace(/^the /, '').replace(/^./, letter => letter.toUpperCase());

const PATTERNS = [
  { key: 'country count', pattern: /^how many countries (?:are there|exist|are in the world)(?: in total)?$/ },
  { key: 'country count', pattern: /^(?:what is )?the (?:number|count) of countries(?: in the world)?$/ },
  { key: 'country landlocked', pattern: /^how many (?:countries are|countries) landlocked$/ },
  { key: 'country un member', pattern: /^how many countries are (?:in|members of) the (?:un|united nations)$/ },
];

const IN_CONTINENT = /^how many countries are (?:there )?in (.+)$/;

export const SHAPES = [IN_CONTINENT, ...PATTERNS.map(entry => entry.pattern)];

export function counts(q, lookup = packLookup) {
  for (const { key, pattern } of PATTERNS) {
    if (!pattern.test(q)) continue;
    const value = lookup('ranking', key);
    if (!value) return undefined;
    if (value.count == null) return undefined;
    if (key === 'country count') return { answer: `The pack holds **${commas(value.count)}** countries, across **${value.continents}** continents.`, ...SOURCE };
    if (key === 'country landlocked') return { answer: `**${commas(value.count)}** countries are landlocked.`, ...SOURCE };
    return { answer: `**${commas(value.count)}** countries are members of the United Nations.`, ...SOURCE };
  }
  const match = q.match(IN_CONTINENT);
  if (match) {
    const continent = match[1].trim();
    const value = lookup('ranking', `country count ${continent}`);
    if (!value?.count) return undefined;
    return { answer: `**${commas(value.count)}** countries are in ${shown(continent)}.`, ...SOURCE };
  }
  return undefined;
}
