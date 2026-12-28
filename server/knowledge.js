// What Sky can answer without the model, and in what order.
//
// A question is offered to the readers cheapest-first: the clock (which is the only answer
// that depends on "now"), two facts about one subject, distance and population, then the
// packed facts, then glossary notes for the model to work from. Every reader returns
// `{ answer, context?, label?, link? }` or undefined, so "nothing" is always a value and
// never an exception.
//
// The readers live one to a file under answers/, the pack itself under pack/, and the
// question folding under text/.
import { clockFor, parseClock, parseZone, zoneFor } from './clock.js';
import { quickAnswer } from './quick/index.js';
import { geoFor, parseDistance, parsePopulation } from './geo.js';
import { FACT_SHAPES, countryFacts, elementFacts, relationFacts } from './facts.js';
import { capitalOf, lookup } from './pack/index.js';
import { chemistry } from './answers/chemistry.js';
import { glossaryNotes } from './answers/glossary.js';
import { geography } from './answers/geography.js';
import { membership } from './answers/membership.js';
import { PROFILE_SHAPES, profileAnswer } from './answers/profile/index.js';
import { RANKING_SHAPES, rankingAnswer } from './answers/ranking/index.js';
import { SHAPES as CODE_SHAPES, codes } from './answers/codes.js';
import { SHAPES as AIRPORT_SHAPES, airports } from './answers/airports.js';
import { SHAPES as STATE_SHAPES, states } from './answers/states.js';
import { SHAPES as ZONE_SHAPES, symbols, zones } from './answers/zones.js';
import { definitionAnswer, spellingAnswer } from './answers/words.js';
import { followQuestion } from './answers/follow.js';
import { repairIntent } from './answers/repair.js';
import { explode } from './swarm/parts.js';
import { subjectNotes } from './topics.js';
import { cleanQuestion, subject } from './text/question.js';

export { lookup };

// Questions a single, checkable answer must satisfy. If the reference set does not hold
// it, the question goes to the model unanswered: glossary notes about the words "capital"
// or "atomic number" only mislead it.
const CHECKABLE = /^(?:(?:what|where|which)(?: city)? is )?(?:the )?(?:capital(?: city)?|currency|continent) (?:of|for|in) |^(?:what|which) currency (?:do|does|is) |^how (?:many|much) (?:protons|electrons|neutrons) |^(?:what|which) (?:is|are) (?:the )?(?:airport|iata) |^(?:what|which) airport |^how many airports? |^(?:what|which) (?:is|are) (?:the )?(?:state |us state )?(?:capital|abbreviation) (?:of|for) |^(?:what|which) (?:us )?state |^(?:what|which) time ?zone |^how many time ?zones |^(?:what is (?:the )?)?(?:chemical symbol|symbol|atomic number|number of protons|electron(?:ic)? configuration) (?:of|for|in) /;
// Authorship is not in the pack. "Who wrote Hamlet?" must not be answered with a note
// defining a hamlet.
const AUTHORSHIP = /^who (?:wrote|painted|composed|invented|discovered|designed|founded|directed|authored|created)\b/;
// Questions that need the open web or the user's own context, not a snapshot. The wording
// half is Unicode-aware: ASCII \b treats "é" as a boundary, so "Rémy" used to look like the
// word "my" and a French commune went to the model instead of the gazetteer.
const LIVE = /[\n`<>]|https?:|^\//;
const LIVE_WORD = /(?<![\p{L}\p{N}])(?:today|current(?:ly)?|latest|recent|live|news|now|my|your|rewrite|translate|write|poem|story|roleplay)(?![\p{L}\p{N}])/iu;
const live = text => LIVE.test(text) || LIVE_WORD.test(text);
const QUESTION = /^(?:who|what|when|where|which|why|how|define|describe|compare|explain|tell me|meaning of|definition of|difference between|capital of|atomic number|chemical symbol|element|give me|is|does|can|are)\b/;

// Noun phrases that are questions: "airports in the united states" has no question word and
// five words, and the word-count gate below used to send it to the model.
const EXTRA_SHAPES = [...AIRPORT_SHAPES, ...STATE_SHAPES, ...ZONE_SHAPES];

const LONGEST_QUESTION = 420;
const LONGEST_CLOCK = 160;
const LONGEST_PLACE = 200;

/** The readers that answer a single fact from the pack, in the order they are tried. */
const readers = (q, repair) => membership(q) ?? geography(q) ?? profileAnswer(q, lookup) ?? rankingAnswer(q, lookup) ?? codes(q, lookup)
  ?? airports(q) ?? states(q, lookup) ?? zones(q, lookup) ?? symbols(q, lookup) ?? chemistry(q)
  ?? countryFacts(q, lookup) ?? elementFacts(q, lookup) ?? relationFacts(q, lookup);

// High-confidence facts can be read directly. For open-ended questions, give
// the language model just the relevant passages, not an entire search index.
export async function knowledgeFor(db, turns, now = new Date(), zone = '') {
  const said = turns.at(-1).text.trim();
  // "and the currency?" is the previous question with its field swapped, so every reader
  // below sees a complete question instead of a fragment.
  const text = followQuestion(said, turns) ?? said;
  // The repaired question is computed at most once, and only when a first attempt found
  // nothing: the readers each take a plausible reading of the same sentence.
  let repaired;
  const repair = () => {
    if (repaired === undefined) repaired = repairIntent(cleanQuestion(text)) ?? null;
    return repaired ?? undefined;
  };

  // Arithmetic, percentages, units and dates have exact answers, so they are computed rather
  // than looked up: a model that does sums in tokens is wrong more often than it is slow, and
  // this costs microseconds.
  if (text.length <= LONGEST_CLOCK) {
    const exact = quickAnswer(text, { now, zone });
    if (exact) return exact;
  }

  // The clock is the one reference answer that depends on "now", so it runs before the
  // guard that hands live questions to search.
  if (text.length <= LONGEST_CLOCK) {
    const find = name => lookup('place', name);
    const clock = clockFor(text, find, now, zone, capitalOf);
    if (clock) return clock;
    const zoneAnswer = zoneFor(text, find, now, capitalOf);
    if (zoneAnswer) return zoneAnswer;
    // A clock question we cannot place (no city, no browser zone) should go to the model
    // unanswered rather than come back with a dictionary entry for "time".
    if (parseClock(text) || parseZone(text)) return undefined;
  }

  // Facts about one subject are answered together, before the single-fact readers get a
  // chance to answer only the last of them. Two parts is the common shape; the swarm's
  // explosion handles three and four, and the parts are answered in parallel.
  if (text.length <= LONGEST_CLOCK) {
    const compound = explode(cleanQuestion(text));
    if (compound) {
      const answers = await Promise.all(compound.map(part => knowledgeFor(db, [{ role: 'user', text: part }], now, zone)));
      const parts = answers.every(answer => answer?.answer) ? answers : [];
      if (parts.length === compound.length) {
        return {
          answer: parts.map(part => part.answer).join('\n\n'),
          context: parts.map(part => part.context).filter(Boolean).join('\n') || undefined,
          label: parts[0].label,
          link: parts[0].link ?? parts[1].link,
        };
      }
    }
  }

  // Distance and population use the same packed place records: coordinates for the
  // great-circle distance, the GeoNames population for the count.
  if (text.length <= LONGEST_PLACE) {
    // A country is not a city: "population of Kenya" must not answer for Kenda, India.
    const find = name => lookup('place', name, !!lookup('country', name, true));
    const geo = geoFor(text, find) ?? (repair() ? geoFor(repair(), find) : undefined);
    if (geo) return geo;
    // "How big is Kenya" reads as a population question and as an area question. The pack
    // holds areas for countries and populations for cities, but never a country's
    // population, so the area is the answer that exists.
    const profile = profileAnswer(cleanQuestion(text), lookup);
    if (profile) return { ...profile, context: profile.answer.replaceAll('**', '') };
    // Same reasoning as the clock: an unanswerable "how far" is not a question about the
    // words "far" or "population".
    if (parseDistance(text) || parsePopulation(text)) return undefined;
  }

  if (text.length > LONGEST_QUESTION || turns.some(t => t.context != null) || live(text)) return undefined;
  let q = cleanQuestion(text);
  // "country code of brazil" asks a question without a question mark, and a code shape is
  // narrow enough to say so.
  const question = QUESTION.test(q) || text.endsWith('?') || CODE_SHAPES.some(pattern => pattern.test(q))
    || EXTRA_SHAPES.some(pattern => pattern.test(q));
  if (!question && q.split(' ').length > 4) return undefined;

  let fact = readers(q);
  // A misspelled intent word would otherwise fall through to glossary notes about the
  // words in the question ("capitl" → nothing, "capitol" → a building).
  if (!fact) {
    const fixed = repair();
    if (fixed) {
      const retried = readers(fixed);
      if (retried) return { ...retried, context: `${retried.answer.replaceAll('**', '')} (the question was read as: ${fixed})` };
      q = fixed;
    }
  }
  if (fact) return { ...fact, context: fact.answer.replaceAll('**', '') };
  if (CHECKABLE.test(q)) return undefined;
  if (AUTHORSHIP.test(q)) return undefined;
  // A country or element field the pack does not hold is not a question about the words in
  // it, for the same reason a missing capital is not.
  if (FACT_SHAPES.some(pattern => pattern.test(q))) return undefined;
  // And a country profile field the pack does not hold (an area for a country world-countries
  // does not list) is the same kind of question: one checkable fact, not a topic.
  if (PROFILE_SHAPES.some(pattern => pattern.test(q))) return undefined;
  // A superlative or a count the pack cannot make ("the largest country in Narnia") is a
  // question about a fact, not about the words in it.
  if (RANKING_SHAPES.some(pattern => pattern.test(q))) return undefined;
  if (CODE_SHAPES.some(pattern => pattern.test(q))) return undefined;

  const topic = subject(q);
  const phrase = ` ${q} `;
  // The subject notes are a database read, and a question must still be answerable when the
  // database is not: the pack does not depend on it, so neither does this.
  const subjects = await subjectNotes(db).catch(() => []);
  const matches = subjects.map(item => {
    const terms = item.terms.filter(t => phrase.includes(` ${t} `));
    return { item, score: Math.max(0, ...terms.map(t => t === topic || t === q ? 1000 : t.length)) };
  }).filter(match => match.score).sort((a, b) => b.score - a.score);
  const best = matches[0];
  if (best?.score === 1000) {
    const { passage, topic: label, link } = best.item;
    return { answer: passage, label, link, context: passage };
  }
  // "Spell receive" is an instruction, not a question, and it is exact when the pack knows the
  // word — so it is answered before the gate that sends non-questions to the model.
  const spelling = spellingAnswer(q);
  if (spelling) return spelling;
  if (!question) return undefined;

  const definition = definitionAnswer(q, topic);
  if (definition) return definition;

  const notes = glossaryNotes(q, topic, matches, lookup);
  return notes ? { context: notes } : undefined;
}
