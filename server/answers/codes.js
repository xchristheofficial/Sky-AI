// The codes a place or a language goes by: ISO 3166 for countries, ISO 639 for languages.
// A person checks these against a form, so the standard travels with the code — "KE" on its
// own means nothing without "ISO 3166-1 alpha-2".
import { lookup as packLookup } from '../pack/index.js';

const COUNTRY = [
  /^(?:what|which) is the (?:iso )?(?:country |iso )?code (?:for|of) (?:the )?(.+)$/,
  /^(?:what|which) (?:iso )?(?:country )?code does (?:the )?(.+?)(?: have| use)?$/,
  /^(?:the )?(?:iso 3166|country) code (?:for|of) (?:the )?(.+)$/,
];

const LANGUAGE = [
  /^(?:what|which) is the (?:iso 639|language) code (?:for|of) (?:the )?(.+?)(?: language)?$/,
  /^(?:what|which) (?:iso 639|language) code does (?:the )?(.+?)(?: language)? (?:have|use)$/,
  /^(?:what|which) (?:iso 639 )?code (?:for|of) (?:the )?(.+?) language$/,
  /^(?:what|which) is the code for (?:the )?(.+?) language$/,
];

/** "what is the iso code for japan" — no word saying which kind of code it is. */
const BARE = /^(?:what|which) is the (?:iso )?code (?:for|of) (?:the )?(.+)$/;

export const SHAPES = [...COUNTRY, ...LANGUAGE];

const SOURCE = { label: 'ISO codes', link: 'https://www.iso.org/iso-3166-country-codes.html' };

const title = name => name.replace(/^./, letter => letter.toUpperCase());

function find(shapes, kind, q, lookup) {
  for (const shape of shapes) {
    const match = q.match(shape);
    if (!match) continue;
    const row = lookup(kind, match[1]);
    if (row) return row;
  }
  return undefined;
}

function countryAnswer(country) {
  const alpha3 = country.iso3 ? `, **${country.iso3}** in alpha-3` : '';
  const calling = country.phone ? ` Its calling code is **+${country.phone}**.` : '';
  return {
    answer: `The country code for ${title(country.name)} is **${country.code}** in ISO 3166-1 alpha-2${alpha3}.${calling}`,
    ...SOURCE,
  };
}

function languageAnswer(language) {
  const also = language.iso1 ? `, and **${language.iso1}** in ISO 639-1` : '';
  return { answer: `${language.language} is **${language.code}** in ISO 639-3${also}.`, ...SOURCE };
}

export function codes(q, lookup = packLookup) {
  const wantsLanguage = /\blanguage\b|\biso 639\b/.test(q);
  if (wantsLanguage) {
    const language = find(LANGUAGE, 'language', q, lookup);
    if (language?.code) return languageAnswer(language);
  }

  const country = find(COUNTRY, 'country', q, lookup);
  if (country?.code) return countryAnswer(country);

  // A question that never says which kind of code it wants: the country comes first, because
  // "the code for Kenya" is a place, and the language is the fallback, because "the code for
  // Swahili" is not a country anybody knows.
  const bare = find([BARE], 'country', q, lookup) ?? find([...LANGUAGE, BARE], 'language', q, lookup);
  if (bare?.code) return bare.language ? languageAnswer(bare) : countryAnswer(bare);
  return undefined;
}
