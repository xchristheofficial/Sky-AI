// The fifty United States: capital, two-letter code, and the reverse questions.
//
// A state is not a country, so this reader is separate from the country profiles — "capital of
// Ohio" and "capital of Kenya" are different lookups, and only one of them is a country. The
// capital reverse index is what lets "which state is Albany the capital of" answer with the
// state, rather than with Ohio's capital because Albany happened to match something else.
import { lookup as packLookup } from '../pack/index.js';

const SOURCE = { label: 'US states', link: 'https://www.census.gov/geographies/reference-files.html' };

const CAPITAL = [
  /^(?:what|which) (?:is|was) (?:the )?capital (?:city )?(?:of|for|in) (?:the (?:us )?state of )?(.+)$/,
  /^(?:what|which) (?:is|was) (.+?) s capital(?: city)?$/,
  /^(?:the )?capital (?:city )?(?:of|for) (?:the (?:us )?state of )?(.+)$/,
];

const WHICH_STATE = [
  /^(?:which|what) (?:us )?state (?:is|has|was) (.+?)(?: the)? capital(?: city)?(?: of)?$/,
  /^(.+?) is the capital of (?:which|what) (?:us )?state$/,
  /^(?:which|what) (?:us )?state has (?:the )?capital (?:city of )?(.+)$/,
];

const ABBREVIATION = [
  /^(?:what|which) (?:is|are) (?:the )?(?:two[- ]letter |postal |us )?(?:state )?(?:abbreviation|code|postal code|initials?) (?:for|of) (?:the (?:us )?state of )?(.+)$/,
  /^(?:what|which) (?:does|do) (.+?) stand for$/,
  /^(.+?) (?:state )?(?:abbreviation|postal code)$/,
];

const WHICH_IS = [
  /^(?:which|what) (?:us )?state (?:is|does) ([a-z]{2})(?: stand for| mean)?$/,
  /^(?:which|what) (?:us )?state (?:has|uses) the (?:code|abbreviation) ([a-z]{2})$/,
];

const ABOUT = [
  /^(?:tell me about|what is|what about|describe) (?:the (?:us )?state of )(.+)$/,
];

/** The shapes that make a phrase a question even without a leading question word. */
export const SHAPES = [...CAPITAL, ...WHICH_STATE, ...ABBREVIATION, ...WHICH_IS, ...ABOUT];

const title = name => name.replace(/^./, letter => letter.toUpperCase());

/** A state's own record, from a name or a code. */
function state(term, lookup) {
  const said = term.trim().replace(/[?.]+$/, '');
  const record = lookup('state', said, true);
  if (record?.name) return record;
  // "state of Ohio" leaves a phrase the shard does not hold; the last word usually does.
  const last = said.split(/\s+/).pop();
  if (last && last !== said) return lookup('state', last, true);
  return undefined;
}

export function states(q, lookup = packLookup) {
  for (const shape of WHICH_STATE) {
    const match = q.match(shape);
    if (!match) continue;
    const found = lookup('state', `capital ${match[1].trim().replace(/[?.]+$/, '')}`, true);
    if (found?.name) return { answer: `${title(match[1].trim())} is the capital of **${found.name}**, in ${found.country}.`, ...SOURCE };
  }

  for (const shape of WHICH_IS) {
    const match = q.match(shape);
    if (!match) continue;
    const found = lookup('state', match[1].trim(), true) ?? lookup('state', match[1].trim().toUpperCase(), true);
    if (found?.name) return { answer: `**${match[1].trim().toUpperCase()}** is ${found.name}, whose capital is ${found.capital}.`, ...SOURCE };
  }

  for (const shape of ABBREVIATION) {
    const match = q.match(shape);
    if (!match) continue;
    const said = match[1].trim();
    // "what does TX stand for" is a code given; "abbreviation for Texas" is a name given.
    if (/^[a-z]{2}$/.test(said)) {
      const found = lookup('state', said, true);
      if (found?.name) return { answer: `**${said.toUpperCase()}** is ${found.name}, whose capital is ${found.capital}.`, ...SOURCE };
    }
    const found = state(said, lookup);
    if (found?.abbr) return { answer: `The abbreviation for **${found.name}** is **${found.abbr}**, and its capital is ${found.capital}.`, ...SOURCE };
  }

  for (const shape of CAPITAL) {
    const match = q.match(shape);
    if (!match) continue;
    const found = state(match[1], lookup);
    if (!found?.capital) continue;
    return { answer: `The capital of **${found.name}** is **${found.capital}**.`, ...SOURCE };
  }

  for (const shape of ABOUT) {
    const match = q.match(shape);
    if (!match) continue;
    const found = state(match[1], lookup);
    // Only a state that really is a state: "what is Texas" answers, "what is Kenya" does not.
    if (!found?.abbr) continue;
    return { answer: `**${found.name}** is a state of the United States, abbreviated **${found.abbr}**, with ${found.capital} as its capital.`, ...SOURCE };
  }
  return undefined;
}
