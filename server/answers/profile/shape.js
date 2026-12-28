// The rest of a country's profile: whether it is landlocked, whether it is in the UN, the
// internet domain, and where it sits.
import { lookup as packLookup } from '../../pack/index.js';
import { SOURCE, degrees, join, title } from './country.js';

const LANDLOCKED = [
  /^is (?:the )?(.+?) (?:a )?landlocked(?: country)?$/,
  /^is (?:the )?(.+?) landlocked$/,
];

const MEMBER = [
  /^is (?:the )?(.+?) (?:a )?(?:member|part) of the (?:un|united nations)$/,
  /^is (?:the )?(.+?) in the (?:un|united nations)$/,
];

// "Country code" is deliberately absent: it means ISO 3166, not the top level domain, and
// this shape used to answer it with ".ke". server/answers/codes.js owns that question now.
const DOMAIN = [
  /^(?:what|which) is the (?:internet )?(?:domain|tld|top level domain|web address) (?:of|for) (?:the )?(.+)$/,
  /^(?:what|which) (?:internet )?(?:domain|tld) does (?:the )?(.+?) (?:use|have)$/,
];

const AT = [
  /^(?:what are )?(?:the )?coordinates of (?:the )?(?:country of )?(.+)$/,
  /^where (?:is|does) (?:the country of )?(.+?) (?:sit|lie)$/,
];

export const SHAPES = [...LANDLOCKED, ...MEMBER, ...DOMAIN, ...AT];

export function shape(q, lookup = packLookup) {
  for (const shape of LANDLOCKED) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (typeof country?.landlocked !== 'boolean') return undefined;
    return { answer: country.landlocked ? `${title(country)} is **landlocked**.` : `${title(country)} is **not landlocked**.`, ...SOURCE };
  }
  for (const shape of MEMBER) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (typeof country?.unMember !== 'boolean') return undefined;
    return { answer: country.unMember ? `Yes — ${country.name} is a **member of the United Nations**.` : `No — ${country.name} is **not a member of the United Nations**.`, ...SOURCE };
  }
  for (const shape of DOMAIN) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.tld) return undefined;
    return { answer: `The internet domain for ${country.name} is **${country.tld}**.`, ...SOURCE };
  }
  for (const shape of AT) {
    const match = q.match(shape);
    if (!match) continue;
    const country = lookup('country', match[1]);
    if (!country?.at) return undefined;
    const [lat, lon] = country.at;
    return {
      answer: `${title(country)} sits at **${degrees(lat, 'N', 'S')}, ${degrees(lon, 'E', 'W')}**${country.subregion ? `, in ${country.subregion}` : ''}.`,
      ...SOURCE,
    };
  }
  return undefined;
}
