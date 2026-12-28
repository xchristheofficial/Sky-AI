// "Is Egypt in Africa?" — answered yes or no against the packed continent, never hedged.
import { lookup as packLookup } from '../pack/index.js';

const CONTINENTS = ['africa', 'asia', 'europe', 'north america', 'south america', 'oceania', 'antarctica'];

export function membership(q, lookup = packLookup) {
  const match = q.match(new RegExp(`^is (?:the )?(.+?) (?:in|part of|located in) (${CONTINENTS.join('|')})$`));
  if (!match) return undefined;
  const country = lookup('country', match[1]);
  if (!country?.continent) return undefined;
  const asked = match[2];
  const actual = country.continent.toLowerCase();
  const yes = asked === actual || (asked === 'oceania' && actual === 'australasia');
  return {
    answer: `${yes ? 'Yes' : 'No'}, ${country.name} is in **${country.continent}**.`,
    label: 'Countries List',
    link: 'https://github.com/annexare/Countries',
  };
}
