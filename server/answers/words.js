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

// Guards, because a packed gloss is data and data is sometimes a number, a list, or missing —
// and "define happy" threw on a second sense that was stored as an object rather than a string.
// A reference layer may decline to answer; it may never throw.
const tidy = definition => {
  const text = typeof definition === 'string' ? definition.trim() : Array.isArray(definition) ? definition.filter(part => typeof part === 'string').join('; ') : '';
  return text ? `${text.replace(/[.; ]+$/, '')}.` : '';
};

// "How do you spell necessary" is exact when the pack knows the word: the letters are the
// headword's own. Nothing is guessed — a term the pack does not hold falls through to the model.
const SPELLING = /^(?:how (?:do|can) (?:you|i|we) (?:spell|write)|spell(?:ing of)?|what(?:'s| is) the spell(?:ing)? of|how is)\s+(.+?)(?:\s+spelled)?$/i;

export function spellingAnswer(q, lookup = packLookup) {
  const match = String(q ?? '').trim().match(SPELLING);
  if (!match) return undefined;
  const term = match[1].trim().replace(/[?.!]+$/, '');
  if (!/^[\p{L}][\p{L}'-]*$/u.test(term) || term.length > 40) return undefined;
  // The spelling shard holds the word exactly as it is written, inflections included, so it is
  // asked first: "spell aardvarks" must not answer for "aardvark" by way of a plural guess.
  const exact = lookup('spell', term, true)?.word ?? lookup('spell', term)?.word;
  const word = typeof exact === 'string' && exact ? exact : wordEntry(term, lookup)?.[0]?.word;
  if (typeof word !== 'string' || !word.length || /\s/.test(word)) return undefined;
  return {
    answer: `**${word}** is spelled ${[...word].join('-')}.`,
    context: `${word} is spelled ${[...word].join('-')}.`,
    label: 'WordNet 3.1',
    link: 'https://wordnet.princeton.edu/',
  };
}

export function definitionAnswer(q, topic, lookup = packLookup) {
  const entries = NOT_A_DEFINITION.test(topic) || q.endsWith('meaning of life') ? undefined : wordEntry(topic, lookup);
  if (!entries?.length) return undefined;
  // Only senses with a usable gloss count: a packed entry with a hole in it must not take the
  // answer down with it, and it must not be shown as if it were a meaning.
  const usable = entries.map(entry => ({ entry, gloss: tidy(entry.definition) })).filter(item => item.gloss);
  if (!usable.length) return undefined;
  const [first, ...rest] = usable;
  const definition = ASKING.test(q);
  const person = /^who (?:is|was) /.test(q) && first.entry.kind === 'person';
  const standalone = usable.length === 1 && /^what (?:is|are) /.test(q) && first.gloss.length >= SHORTEST_STANDALONE;
  if (!definition && !person && !standalone) return undefined;
  const answer = `**${first.entry.word}** — ${first.gloss}` + (definition && rest.length ? `\n\nAnother meaning: ${rest[0].gloss}` : '');
  return {
    answer,
    context: answer.replaceAll('**', ''),
    label: first.entry.open ? 'Open English WordNet' : 'WordNet 3.1',
    link: first.entry.open ? 'https://en-word.net/' : 'https://wordnet.princeton.edu/',
  };
}
