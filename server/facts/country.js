// Calling code, official languages, currency code, and the two reverse lookups: which
// countries use a currency, and where a language is official.
import { country, list, sample } from './shared.js';

export function countryFacts(q, lookup) {
  // "Country code" is not a calling code — that is ISO 3166 and belongs to
  // server/answers/codes.js. Asking for it here used to answer with the dialling prefix.
  const code = q.match(/^(?:what is |which is |what are |which are )?(?:the )?(?:calling|dial?ling|phone|telephone) code(?: is it)? (?:of|for) (?:the )?(.+)$/)
    ?? q.match(/^(.+?) s (?:calling|dial?ling|phone|telephone) code$/);
  if (code) {
    const found = country(code[1], lookup);
    if (!found?.phone) return;
    return { answer: `The calling code for ${found.name} is **+${found.phone}**.`, label: 'Countries List', link: 'https://github.com/annexare/Countries' };
  }

  const languages = q.match(/^(?:what|which) languages? (?:is |are )?(?:spoken|used|official)?(?: officially)?(?: in| of)? (?:the )?(.+)$/)
    ?? q.match(/^(?:what|which) language (?:do|does|is) (?:they|people|the people)? ?(?:speak|spoken|use|used)(?: in)? (?:the )?(.+)$/)
    ?? q.match(/^(?:what|which) language is spoken in (?:the )?(.+)$/);
  if (languages) {
    const found = country(languages[1], lookup);
    if (!found?.languages?.length) return;
    return {
      answer: found.languages.length === 1
        ? `The official language of ${found.name} is **${found.languages[0]}**.`
        : `${found.name} has ${found.languages.length} official languages: **${list(found.languages)}**.`,
      label: 'Countries List',
      link: 'https://github.com/annexare/Countries',
    };
  }

  const currencyCode = q.match(/^(?:what is |which is )?(?:the )?currency code (?:of|for) (?:the )?(.+)$/)
    ?? q.match(/^(.+?) s currency code$/);
  if (currencyCode) {
    const found = country(currencyCode[1], lookup);
    if (!found?.currencyCode) return;
    return {
      answer: `The currency code for ${found.name} is **${found.currencyCode}**${found.currency ? ` (${found.currency})` : ''}.`,
      label: 'Countries List',
      link: 'https://github.com/annexare/Countries',
    };
  }

  const usesCurrency = q.match(/^(?:which|what) (?:countries|places|territories)(?: and territories)? use (?:the )?(.+)$/)
    ?? q.match(/^(?:where|in which countries) is (?:the )?(.+?) (?:used|accepted)$/);
  if (usesCurrency) {
    const wanted = usesCurrency[1].trim();
    const byCode = lookup('currency', wanted);
    const record = byCode ?? lookup('currency', wanted.replace(/\s+/g, ' '));
    if (!record?.countries?.length) return;
    const names = record.countries;
    const answer = names.length === 1
      ? `**${record.code}** (${record.currency}) is the currency of ${names[0]}.`
      : names.length === 2
        ? `**${record.code}** (${record.currency}) is the currency of ${list(names)}.`
        : `**${record.code}** (${record.currency}) is the currency of ${names.length} countries and territories: ${sample(names, 8)}.`;
    return { answer, label: 'Countries List', link: 'https://github.com/annexare/Countries' };
  }

  const speaks = q.match(/^(?:which|what) (?:countries|places)(?: and territories)? (?:speak|use) (.+)$/)
    ?? q.match(/^where is (.+) spoken$/);
  if (speaks) {
    const record = lookup('language', speaks[1].trim());
    if (!record?.countries?.length) return;
    const names = record.countries;
    const answer = names.length === 1
      ? `**${record.language}** is an official language in ${names[0]}.`
      : names.length === 2
        ? `**${record.language}** is an official language in ${list(names)}.`
        : `**${record.language}** is an official language in ${names.length} countries and territories: ${sample(names, 8)}.`;
    return { answer, label: 'Countries List', link: 'https://github.com/annexare/Countries' };
  }
}

/** Mass, melting and boiling points, density, group and discovery. */
