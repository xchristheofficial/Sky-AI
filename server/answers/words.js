// Definitions. WordNet stores a short gloss per sense; the pack keeps the two leading
// senses of each term, biggest sense first.
import { lookup as packLookup } from '../pack/index.js';

/** The packed senses for a term, tolerating a plural. */
export function wordEntry(term, lookup = packLookup) {
  return lookup('word', term) ?? (term.length > 4 && term.endsWith('s') ? lookup('word', term.slice(0, -1)) : undefined);
}

// "meaning of life" is a joke, not a lookup: the phrase's second word is not a head noun.
const NOT_A_DEFINITION = /^(?:capital(?: city)? of |meaning of life$)/;

/** A gloss is only offered when the question is clearly asking for one. */
const ASKING = /^(?:define|meaning of|definition of|what does|what is (?:the )?(?:definition|meaning) of)\b/;
const SHORTEST_STANDALONE = 34;

const tidy = definition => `${definition.replace(/[.; ]+$/, '')}.`;

export function definitionAnswer(q, topic, lookup = packLookup) {
  const entries = NOT_A_DEFINITION.test(topic) || q.endsWith('meaning of life') ? undefined : wordEntry(topic, lookup);
  if (!entries?.length) return undefined;
  const definition = ASKING.test(q);
  const person = /^who (?:is|was) /.test(q) && entries[0].kind === 'person';
  const standalone = entries.length === 1 && /^what (?:is|are) /.test(q) && entries[0].definition.length >= SHORTEST_STANDALONE;
  if (!definition && !person && !standalone) return undefined;
  const first = entries[0];
  const answer = `**${first.word}** — ${tidy(first.definition)}`
    + (definition && entries.length > 1 ? `\n\nAnother meaning: ${tidy(entries[1])}` : '');
  return {
    answer,
    context: answer.replaceAll('**', ''),
    label: first.open ? 'Open English WordNet' : 'WordNet 3.1',
    link: first.open ? 'https://en-word.net/' : 'https://wordnet.princeton.edu/',
  };
}
