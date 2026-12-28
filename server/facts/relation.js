// Synonyms and antonyms of a word's leading sense, from the relations shard.
import { list, plain } from './shared.js';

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
