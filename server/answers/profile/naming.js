// Names a country goes by: its official name, what its people are called, and what other
// languages call it.
import { lookup as packLookup } from '../../pack/index.js';
import { SOURCE, title } from './country.js';

const OFFICIAL = [
  /^(?:what|which) is (?:the )?official name of (?:the )?(.+)$/,
  /^(?:the )?official name of (?:the )?(.+)$/,
  /^(.+) s official name$/,
  /^full name of (?:the )?(.+)$/,
];

const DEMONYM = [
  /^what (?:is|are) (?:a |the )?(?:person|people|someone|somebody|citizen|national|resident)s? from (?:the )?(.+?) (?:called|known as)$/,
  /^what do you call (?:a person|someone|people) (?:from|in) (?:the )?(.+)$/,
  /^(?:what|which) (?:is|are) (?:the )?demonyms? (?:of|for) (?:the )?(.+)$/,
  /^(?:the )?demonym (?:of|for) (?:the )?(.+)$/,
  /^(?:what|which) (?:is|are) (?:the )?nationality (?:of|for) (?:the )?(.+)$/,
  /^what are (?:the )?people of (?:the )?(.+?) called$/,
  /^what (?:is|are) (?:a |the )?(?:person|people|citizen|national)s? (?:of|from) (?:the )?(.+?) (?:called|known as)$/,
];

const TRANSLATED = [
  /^what is (?:the )?(.+?) called in (?:the )?([a-z]+)$/,
  /^how do you say (?:the )?(.+?) in (?:the )?([a-z]+)$/,
  /^what does (?:the )?(.+?) mean in (?:the )?([a-z]+)$/,
];

export const SHAPES = [...OFFICIAL, ...DEMONYM, ...TRANSLATED];

export function naming(q, lookup = packLookup) {
  for (const shape of OFFICIAL) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    // A country whose official name is its common name has nothing extra to report.
    if (!country?.official || country.official.toLowerCase() === country.name.replace(/^the /, '').toLowerCase()) return undefined;
    return { answer: `The official name of ${country.name} is the **${country.official}**.`, ...SOURCE };
  }
  for (const shape of DEMONYM) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.demonym) return undefined;
    return { answer: `A person from ${country.name} is **${country.demonym}**.`, ...SOURCE };
  }
  for (const shape of TRANSLATED) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    const spoken = Object.keys(country?.names ?? {}).find(key => key.toLowerCase() === match[2]);
    if (!spoken) return undefined;
    return { answer: `In ${spoken}, ${country.name} is **${country.names[spoken]}**.`, ...SOURCE };
  }
  return undefined;
}
