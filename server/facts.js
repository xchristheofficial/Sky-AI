// Country details, element properties and word relations, all read from the packed
// reference shards. Each function takes the lookup function so it can be tested without
// a pack, and returns the same { answer, context, label, link } shape as knowledge.js.
// Nothing here estimates: if the field is missing, the answer is silence.

const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const list = (items, type = 'conjunction') => new Intl.ListFormat('en', { type }).format(items);
const round = (value, places) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
// The periodic table ships SI temperatures; a reader thinks in °C.
const celsius = kelvin => Math.round(kelvin - 273.15);
const fahrenheit = kelvin => Math.round((kelvin - 273.15) * 9 / 5 + 32);
// "Aland, Andorra, … and 25 more." reads better than two "and"s.
const sample = (names, shown) => {
  const rest = names.length - shown;
  return list(rest > 0 ? [...names.slice(0, shown), `${rest} more`] : names.slice(0, shown));
};

const plain = text => /^[a-z0-9 .'-]+$/.test(text);

function country(name, lookup) {
  const clean = name.trim();
  const record = lookup('country', clean) ?? (clean.startsWith('the ') ? undefined : lookup('country', `the ${clean}`));
  return record?.capital ? record : undefined;
}

function element(name, lookup) {
  const clean = name.trim().replace(/^(?:the element |element )/, '');
  const record = lookup('element', clean);
  return record?.number ? record : undefined;
}

/** Calling code, official languages, currency code, and reverse lookups. */
export function countryFacts(q, lookup) {
  const code = q.match(/^(?:what is |which is |what are |which are )?(?:the )?(?:calling|dial?ling|phone|telephone|country) code(?: is it)? (?:of|for) (?:the )?(.+)$/)
    ?? q.match(/^(.+?) s (?:calling|dial?ling|phone|telephone|country) code$/);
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
export function elementFacts(q, lookup) {
  const mass = q.match(/^(?:what is |which is )?(?:the )?(?:atomic mass|atomic weight|mass number) (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (mass) {
    const found = element(mass[1], lookup);
    if (!found?.mass) return;
    return {
      answer: `The atomic mass of ${found.name.toLowerCase()} is **${round(found.mass, 2)} u**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const thermal = q.match(/^(?:what is |which is )?(?:the )?(melting point|melting temperature|boiling point|boiling temperature) (?:of|for) (?:the )?(?:element )?(.+?)(?: in (fahrenheit|celsius|kelvin|°f|°c))?$/);
  if (thermal) {
    const found = element(thermal[2], lookup);
    const kelvin = thermal[1].startsWith('melting') ? found?.melting : found?.boiling;
    if (!kelvin) return;
    const verb = thermal[1].startsWith('melting') ? 'melts' : 'boils';
    // Answer in the scale the question used, with a second scale for orientation.
    const scale = thermal[3]?.startsWith('f') ? 'fahrenheit' : thermal[3] ?? '';
    const answer = scale === 'fahrenheit'
      ? `${found.name} ${verb} at **${commas(fahrenheit(kelvin))} °F** (${commas(celsius(kelvin))} °C).`
      : scale === 'kelvin'
        ? `${found.name} ${verb} at **${commas(round(kelvin, 1))} K** (${commas(celsius(kelvin))} °C).`
        : `${found.name} ${verb} at **${commas(celsius(kelvin))} °C** (${commas(round(kelvin, 1))} K).`;
    return {
      answer,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const density = q.match(/^(?:what is |which is )?(?:the )?density (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (density) {
    const found = element(density[1], lookup);
    if (!found?.density) return;
    return {
      answer: `The density of ${found.name.toLowerCase()} is **${round(found.density, 2)} g/cm³**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const group = q.match(/^(?:what|which) (?:group|block|type of element|kind of element|category) (?:is|does) (?:the element )?(.+?)(?: belong to| in| part of)?$/);
  if (group) {
    const found = element(group[1], lookup);
    if (!found?.block) return;
    return {
      answer: `${found.name} is a **${found.block.toLowerCase()}**${found.state ? `, ${found.state.toLowerCase()} at room temperature` : ''}.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const discovered = q.match(/^when was (?:the element )?(.+?) discovered$/);
  if (discovered) {
    const found = element(discovered[1], lookup);
    if (!found?.discovered) return;
    return {
      answer: /^(?:ancient|prehistoric)$/i.test(found.discovered)
        ? `${found.name} has been known since **${found.discovered.toLowerCase()} times**.`
        : `${found.name} was discovered in **${found.discovered}**.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const state = q.match(/^is (.+?) (?:a|an) (metal|nonmetal|metalloid|liquid|solid|gas)$/);
  if (state) {
    const found = element(state[1], lookup);
    if (!found?.block) return;
    const block = found.block.toLowerCase();
    const asked = state[2];
    const yes = asked === 'metal'
      ? /metal$/.test(block) && !/metalloid|nonmetal/.test(block)
      : asked === 'liquid' || asked === 'solid' || asked === 'gas'
        ? found.state.toLowerCase() === asked
        : block.includes(asked);
    return {
      answer: `${yes ? 'Yes' : 'No'} — ${found.name} is a **${block}**${found.state ? `, ${found.state.toLowerCase()} at room temperature` : ''}.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }

  const electronegativity = q.match(/^(?:what is |which is )?(?:the )?electronegativity (?:of|for) (?:the )?(?:element )?(.+)$/);
  if (electronegativity) {
    const found = element(electronegativity[1], lookup);
    if (!found?.electronegativity) return;
    return {
      answer: `The electronegativity of ${found.name.toLowerCase()} is **${round(found.electronegativity, 2)}** on the Pauling scale.`,
      label: `PubChem · ${found.name}`,
      link: `https://pubchem.ncbi.nlm.nih.gov/element/${found.name}`,
    };
  }
}

/** Synonyms and antonyms of the leading WordNet sense. */
export function relationFacts(q, lookup) {
  const subject = text => text.trim().replace(/^(?:the word |the )/, '').replace(/[?.!]+$/, '').trim();

  const synonyms = q.match(/^(?:what is |what are |give me |tell me )?(?:a |the |some )?(?:synonyms?|synonyms? for|similar words?)(?: (?:of|for))? (?:the word )?(.+)$/)
    ?? q.match(/^(?:what is |what are )?(?:another word|a word) (?:for|that means(?: the same as)?) (?:the word )?(.+)$/)
    ?? q.match(/^(?:give me |what are )?(?:words?|synonyms?)(?: that mean)?(?: the same as)? (?:the word )?(.+)$/);
  if (synonyms) {
    const word = subject(synonyms[1]);
    if (!plain(word)) return;
    const entry = lookup('relation', word);
    const display = lookup('word', word)?.[0]?.word ?? word;
    if (!entry?.synonyms?.length) return;
    return {
      answer: `Synonyms of **${display}**: ${list(entry.synonyms)}.`,
      label: 'WordNet 3.1',
      link: 'https://wordnet.princeton.edu/',
    };
  }

  const antonyms = q.match(/^(?:what is |what are |give me |tell me )?(?:the )?(?:antonyms?|opposite(?: word)?s?)(?: (?:of|for|to)) (?:the word )?(.+)$/)
    ?? q.match(/^what is the opposite of (?:the word )?(.+)$/);
  if (antonyms) {
    const word = subject(antonyms[1]);
    if (!plain(word)) return;
    const entry = lookup('relation', word);
    const display = lookup('word', word)?.[0]?.word ?? word;
    if (!entry?.antonyms?.length) return;
    return {
      answer: `The opposite of **${display}** is **${list(entry.antonyms, 'disjunction')}**.`,
      label: 'WordNet 3.1',
      link: 'https://wordnet.princeton.edu/',
    };
  }
}

// The question shapes above, for the guard that keeps glossary notes away from a
// timeout question the pack cannot answer.
export const FACT_SHAPES = [
  /^(?:what is |which is |what are |which are )?(?:the )?(?:calling|dial?ling|phone|telephone|country) code /,
  /^(?:what|which) languages? /,
  /^(?:what|which) language (?:do|does|is) /,
  /^(?:what is |which is )?(?:the )?currency code /,
  /^(?:which|what) (?:countries|places|territories)(?: and territories)? (?:use|speak) /,
  /^(?:what is |which is )?(?:the )?(?:atomic mass|atomic weight) /,
  /^(?:what is |which is )?(?:the )?(?:melting|boiling) (?:point|temperature) (?:of|for) .*(?: in (?:fahrenheit|celsius|kelvin|°f|°c))?$/,
  /^(?:what is |which is )?(?:the )?density /,
  /^(?:what|which) (?:group|block|type of element|kind of element|category) (?:is|does) /,
  /^when was .+ discovered$/,
  /^(?:what is |which is )?(?:the )?electronegativity /,
  /^(?:what is |what are |give me |tell me )?(?:a |the |some )?(?:synonyms?|antonyms?|opposite) /,
  /^(?:what is |what are )?(?:another word|a word) /,
  /^what is the opposite of /,
];
