// "and the currency?" after "what is the capital of Kenya" means the same subject with a
// different field. The field is swapped, not appended: appending produced "the capital of
// the currency" and answered nothing.
import { cleanQuestion } from '../text/question.js';

const FIELD = /^(?:what|which) (?:(?:is|are|was|were) )?(?:the )?(?<field>.+?) (?:of|for) (?:the )?(?<subject>.+)$/;
const PLACE = /^where is (?:the )?(?:city of )?(?<subject>.+?)(?: located)?$/;

// Only a field swaps in: "what about Brazil?" is a new subject, not the old one's field,
// and must not become "the brazil of Kenya".
const FIELD_WORD = /^(?:capital(?: city)?|currency(?: code)?|continent|population|time ?zone|tz|coordinates|location|languages?|calling code|phone code|dialling code|atomic (?:number|mass)|mass|symbol|chemical symbol|electron configuration|density|melting point|boiling point|group|block|electronegativity|discovery|synonyms?|antonyms?)$/;

export function followUp(prior, asked) {
  const want = asked.replace(/^(?:the|a|an) /, '').trim();
  if (!FIELD_WORD.test(want)) return undefined;
  const field = prior.match(FIELD);
  if (field) return `what is the ${want} of ${field.groups.subject}`;
  // "where is Nairobi" then "and the population?" — the subject is the city.
  const place = prior.match(PLACE);
  if (place) return `what is the ${want} of ${place.groups.subject}`;
  return undefined;
}

/** A follow-up question, rebuilt as the previous one with another field. */
export function followQuestion(text, turns) {
  const match = cleanQuestion(text).match(/^(?:and|what about|how about) (?:the |its |their )?(.+)$/);
  if (!match || turns.at(-3)?.role !== 'user') return undefined;
  const rest = match[1];
  return followUp(cleanQuestion(turns.at(-3).text), rest)
    // "and the capital of Brazil?" names its own subject: only the conjunction goes.
    ?? (/\bof\b/.test(rest) ? rest : undefined);
}
