// When the pack cannot answer, a question still gets useful context: the subject notes
// that matched, and short glosses of the words in it. That context is handed to the model,
// never shown as an answer.
import { wordEntry } from './words.js';

const LONGEST_NOTE = 1450;
const MOST_NOTES = 3;
const MOST_WORDS = 34;

// Words that carry no meaning on their own; glossing them would only pad the prompt.
const EMPTY = /^(?:the|and|why|what|which|who|can|how|are|between|that|this|does|from|for|with|some|have|about|example|difference|work|using|simple|terms|explain|when|where|did|was|were|more|like|into|use|mean|word|important|many|much|give|make|tell|compare|than|their|they|country|city|continent|capital|currency|element|symbol|atom|atoms|protons|electrons|configuration)$/;

/**
 * @param {string} q        the cleaned question
 * @param {string} topic    its subject, with the question words removed
 * @param {{item: object}[]} matches  subject notes that matched, best first
 */
export function glossaryNotes(q, topic, matches, lookup) {
  const notes = matches.slice(0, MOST_NOTES).map(({ item }) => item.passage);
  const words = topic.split(' ').slice(0, MOST_WORDS);
  for (let i = 0; i < words.length && notes.length < MOST_NOTES; i++) {
    if (words[i].length < 3 || EMPTY.test(words[i])) continue;
    for (let n = Math.min(5, words.length - i); n > 0; n--) {
      const term = words.slice(i, i + n).join(' ');
      if (matches.some(({ item }) => item.terms.some(t => ` ${t} `.includes(` ${term} `)))) { i += n - 1; break; }
      const hit = wordEntry(term, lookup);
      if (!hit || (n === 1 && (hit.length > 2 || hit[0].kind !== 'noun' || words[i].length < 4))) continue;
      const note = `${hit[0].word}: ${hit[0].definition}`;
      if (hit[0].definition.length > 24 && !notes.includes(note)) notes.push(note);
      i += n - 1;
      break;
    }
  }
  return notes.length ? notes.join('\n').slice(0, LONGEST_NOTE) : undefined;
}
