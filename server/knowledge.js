import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { clockFor, parseClock, parseZone, zoneFor } from './clock.js';
import { geoFor, parseDistance, parsePopulation } from './geo.js';
import { FACT_SHAPES, countryFacts, elementFacts, relationFacts } from './facts.js';
import { allowance, distance } from './fuzzy.js';

// Immutable reference snapshot, sharded by type and — for words and places — by the
// first letter of the term. Only the shard a question needs is inflated, which is what
// keeps a serverless cold start in the tens of milliseconds.
// Sources, versions, transformations and licences: public/knowledge-credits.txt.
const SHARD = { word: 'words', relation: 'relations', place: 'places', country: 'countries', element: 'elements', currency: 'currency', language: 'language' };
const SPLIT = new Set(['word', 'relation', 'place']);
const shards = new Map();
let warned = false;
const bucket = term => (/^[a-z0-9]/.test(term) ? term[0] : '_');

// Built by `npm run build:knowledge`; absent in a bare checkout. A missing pack
// must degrade to "no reference notes", never to a thrown error on every request.
// A shard that is simply empty (no city starts with that letter) is not a warning.
function packed(type, term) {
  const group = SHARD[type];
  if (!group) return undefined;
  const path = join('server', 'knowledge', ...(SPLIT.has(type) ? [group, bucket(term) + '.gz'] : [group + '.gz']));
  if (shards.has(path)) return shards.get(path) ?? undefined;
  try {
    const data = gunzipSync(readFileSync(join(process.cwd(), path)));
    shards.set(path, data);
    return data;
  } catch {
    shards.set(path, null);
    if (!warned) {
      warned = true;
      console.warn('Sky reference pack not found. Run `npm run build:knowledge` to answer factual questions locally.');
    }
    return undefined;
  }
}

const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Binary search on the raw bytes: compare only the term, parse only on a hit.
function seek(data, key) {
  let left = 0, right = data.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    const start = mid ? data.lastIndexOf(10, mid - 1) + 1 : 0;
    const tab = data.indexOf(9, start);
    if (tab < 0) break;
    const cmp = data.compare(key, 0, key.length, start, tab);
    if (cmp === 0) return { found: true, start, tab, end: data.indexOf(10, tab) };
    if (cmp > 0) right = start;
    else left = data.indexOf(10, tab) + 1;
  }
  return { found: false, start: left };
}

function row(data, at) {
  const tab = data.indexOf(9, at);
  const end = data.indexOf(10, tab);
  return { term: data.toString('utf8', at, tab), value: JSON.parse(data.toString('utf8', tab + 1, end)), end: end + 1 };
}

// A typo is corrected from the sorted neighbourhood of the insertion point: the
// intended term is almost always a line or two away.
function near(data, key, term, limit) {
  const { start } = seek(data, key);
  let best;
  let at = start;
  for (let seen = 0; seen < 24 && at > 0; seen++) {
    at = data.lastIndexOf(10, at - 2) + 1;
    if (at <= 0) break;
    const candidate = row(data, at);
    const gap = distance(candidate.term, term, limit);
    if (gap <= limit && (!best || gap < best.gap)) best = { gap, candidate };
    if (best?.gap === 1) break;
  }
  at = start;
  for (let seen = 0; seen < 24 && at < data.length; seen++) {
    const candidate = row(data, at);
    const gap = distance(candidate.term, term, limit);
    if (gap <= limit && (!best || gap < best.gap)) best = { gap, candidate };
    if (best?.gap === 1) break;
    at = candidate.end;
  }
  return best?.candidate;
}

/** The capital of a country, folded the way the place shard is keyed. */
function capitalOf(term, exact = false) {
  // countries-list already carries the alternates people type — uk, usa, uae, holland,
  // britain, burma, swaziland — so the pack is the only list of names to keep current.
  const record = lookup('country', term, exact);
  if (!record?.capital) return;
  const name = record.name ?? term;
  // The answer reads "the capital of the United States"; a comma list does not, which
  // is why only this path adds the article.
  const article = /^(?:United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros|Seychelles|Solomon Islands|Central African|Dominican|Democratic|Ivory Coast|Congo)/.test(name);
  return { country: article ? `the ${name}` : name, capital: normalize(record.capital) };
}

function lookup(type, term, exact = false) {
  if (!term || term.length > 100) return undefined;
  const data = packed(type, term);
  if (!data) return undefined;
  const key = Buffer.from(term);
  const hit = seek(data, key);
  if (hit.found) return JSON.parse(data.toString('utf8', hit.tab + 1, hit.end));
  // Accept one slip for a five-letter term, two for nine or more: "kenyaa" and
  // "mombassa" resolve, "teh" does not become "tea".
  const limit = exact ? 0 : allowance(term);
  if (!limit) return undefined;
  return near(data, key, term, limit)?.value;
}

// Only public subject notes are cached. No question, conversation or file is
// stored here or sent to a search provider. A failed refresh keeps the last copy.
let topics = [], refreshAt = 0, loading;
async function subjectNotes(db) {
  if (Date.now() < refreshAt) return topics;
  loading ??= (async () => {
    const { data, error } = await db.from('sky_knowledge').select('topic,aliases,passage,link').order('topic').limit(500).abortSignal(AbortSignal.timeout(1800));
    if (error) throw error;
    topics = data.map(row => ({ ...row, terms: [row.topic, ...row.aliases].map(normalize).filter(Boolean) }));
    refreshAt = Date.now() + 300000;
  })().catch(() => { refreshAt = Date.now() + 15000; }).finally(() => { loading = undefined; });
  await loading;
  return topics;
}

const CONTINENTS = ['africa', 'asia', 'europe', 'north america', 'south america', 'oceania', 'antarctica'];

// "Is Egypt in Africa?" — answered as a yes or a no, never as a hedge.
function membership(q) {
  const match = q.match(new RegExp(`^is (?:the )?(.+?) (?:in|part of|located in) (${CONTINENTS.join('|').replace(/ /g, ' ')})$`));
  if (!match) return;
  const country = lookup('country', match[1]);
  if (!country?.continent) return;
  const asked = match[2];
  const actual = country.continent.toLowerCase();
  const yes = asked === actual || (asked === 'oceania' && actual === 'australasia');
  return {
    answer: `${yes ? 'Yes' : 'No'}, ${country.name} is in **${country.continent}**.`,
    label: 'Countries List',
    link: 'https://github.com/annexare/Countries',
  };
}

function geography(q) {
  q = q.replace(/^(?:what is )?(?:the name of )?(.+) s (capital|currency|continent)$/, '$2 of $1')
    .replace(/^(?:what|which) currency (?:do|does) (.+) use$/, 'currency of $1');
  const field = q.match(/^(?:(?:what|where|which)(?: city)? is )?(?:the )?(capital(?: city)?|currency|continent) (?:of|for|in) (?:the )?(.+)$/);
  const location = q.match(/^(?:where is|(?:what|which) (?:country|continent) is|(?:what (?:is|are) )?(?:the )?(?:coordinates|location) of) (?:the )?(?:city of )?(.+?)(?: located)?(?: in)?$/);
  if (!field && !location) return;
  const name = field?.[2] ?? location[1];
  const country = lookup('country', name);
  if (country) {
    const title = country.name.replace(/^the /, 'The ');
    let answer;
    if (!field || field[1] === 'continent') {
      if (!country.continent || /coordinates/.test(q)) return;
      answer = `${title} is in **${country.continent}**.`;
    } else if (field[1].startsWith('capital') && country.capital) {
      answer = `The capital of ${country.name} is **${country.capital}**${country.capital.endsWith('.') ? '' : '.'}`;
    } else if (field[1] === 'currency' && country.currency) {
      answer = `${title} uses the **${country.currency}**.`;
    }
    if (answer) return { answer, label: 'Countries List', link: 'https://github.com/annexare/Countries' };
  }
  if (!location || name.length < 3) return;
  const places = lookup('place', name) ?? lookup('place', `${name} city`);
  if (!places) return;
  const where = p => [p.region, p.country].filter(Boolean).join(', ');
  const [place, next] = places;
  // A town named Earth or Mars is not usually the subject of “Where is Earth?”. A city of
  // millions that shares its name with a state is: “Where is New York?” means the city.
  const meanings = lookup('word', name);
  const famous = (place.population ?? 0) >= 1000000;
  if (!famous && meanings && !q.includes('city of ') && !meanings.some(s => /\b(?:city|capital|town|village|port|municipality|seaport|resort|metropolis|borough|suburb)\b/i.test(s.definition))) return;
  // Only ask which one was meant when the biggest match is not clearly the one
  // people mean: Austin, Texas outranks Austin, Minnesota by a wide margin.
  const comparable = next && !(place.population && next.population && place.population >= next.population * 8);
  if (comparable) {
    const options = new Intl.ListFormat('en', { type: 'disjunction' }).format([...places.slice(0, 3).map(where), 'another location']);
    return { answer: `Several places are called ${place.name}. Do you mean ${options}?` };
  }
  const coords = /coordinates/.test(q) ? ` Its coordinates are about ${Math.abs(place.lat)}° ${place.lat < 0 ? 'S' : 'N'}, ${Math.abs(place.lon)}° ${place.lon < 0 ? 'W' : 'E'}.` : '';
  return { answer: `${place.name} is in **${where(place)}**${place.continent ? `, in ${place.continent}` : ''}.${coords}`, label: 'GeoNames', link: `https://www.geonames.org/${place.id}/` };
}

function chemistry(q) {
  const match = q.match(/^(?:what is (?:the )?)?(?:chemical symbol|symbol|atomic number|number of protons|electron(?:ic)? configuration) (?:of|for|in) (.+)$/)
    || q.match(/^how many (?:protons|electrons) (?:does (?:a |an )?(?:neutral )?(.+?) (?:atom )?have|are (?:there )?in (?:a |an )?(?:neutral )?(.+?)(?: atom)?)$/)
    || q.match(/^(?:(?:which|what) (?:chemical )?element (?:has|is|uses)|element) (?:the )?(?:(?:atomic )?number |(?:chemical )?symbol )?([a-z]{1,2}|\d{1,3})(?: protons)?$/);
  if (!match) return;
  const element = lookup('element', (match[1] ?? match[2]).replace(/^(?:atom of |the element )/, ''));
  if (!element) return;
  const { name, symbol, number, configuration } = element;
  let answer = `**${name}** (${symbol}) has atomic number **${number}**. Each atom has ${number} proton${number === 1 ? '' : 's'}.`;
  if (q.includes('symbol')) answer = `The chemical symbol for ${name.toLowerCase()} is **${symbol}**.`;
  if (q.includes('electrons')) answer = `A neutral atom of ${name.toLowerCase()} has **${number} electron${number === 1 ? '' : 's'}**, matching its ${number} proton${number === 1 ? '' : 's'}.`;
  if (q.includes('configuration')) answer = `The electron configuration of ${name.toLowerCase()} (${symbol}) is **${configuration}**.`;
  return { answer, label: `PubChem · ${name}`, link: `https://pubchem.ncbi.nlm.nih.gov/element/${name}` };
}

// The words that decide which answerer runs. A misspelling here is not a typo in the
// subject, it is the question being lost, so it is repaired before the answerers give
// up — but only for words the dictionary does not already know, so "county" is never
// rewritten into "country".
const INTENT = ['capital', 'currency', 'continent', 'population', 'element', 'symbol', 'atomic', 'configuration', 'electronic', 'protons', 'electrons', 'coordinates', 'definition', 'meaning', 'distance'];
// "capitol" is a real word (a building) and the most common misspelling of "capital",
// so distance alone cannot catch it.
const CONFUSED = { capitol: 'capital', capitols: 'capitals' };

function repairIntent(q) {
  let changed = false;
  let looked = 0;
  const repaired = q.split(' ').map(word => {
    if (word.length < 5 || INTENT.includes(word)) return word;
    if (CONFUSED[word] && q.includes(`${word} of `)) {
      changed = true;
      return CONFUSED[word];
    }
    if (looked++ > 12 || lookup('word', word, true)) return word;
    for (const intent of INTENT) {
      if (Math.abs(intent.length - word.length) <= 1 && distance(word, intent, 1) === 1) {
        changed = true;
        return intent;
      }
    }
    return word;
  });
  return changed ? repaired.join(' ') : undefined;
}

const cleanQuestion = text => normalize(text.replace(/\b(?:[a-z]\.)+[a-z]\b\.?/gi, token => token.replaceAll('.', ''))
  .replace(/\b(what|where|who)[’']s\b/gi, '$1 is').replace(/[’']s\b/gi, ' s'))
  .replace(/^(?:please |can you |could you |would you )+/, '').replace(/ please$/, '')
  .replace(/^(?:who (?:is|was) )?(?:the )?author of /, 'who wrote ');
// "What is the capital and currency of Kenya?" is two questions about one subject, so
// it becomes two: the parts are answered separately and only joined when both answer,
// which keeps a false split ("a language and a dialect of English") from inventing one.
const splitCompound = q => {
  const match = q.match(/^(?:what|which) (?:is|are) (?:the )?(.+?) and (.+?)(?: of| in| for) (.+)$/);
  if (!match) return;
  const [, first, second, subject] = match;
  if (first.length > 40 || second.length > 40 || subject.length > 60) return;
  // "the" is kept: "what is population of Tokyo" is not the shape the readers parse.
  return [`what is the ${first} of ${subject}`, `what is the ${second} of ${subject}`];
};

// "and the currency?" after "what is the capital of Kenya" means the same subject with a
// different field. The fields are swapped, not appended: appending produced "the capital
// of the currency" and answered nothing.
const FIELD = /^(?:what|which) (?:(?:is|are|was|were) )?(?:the )?(?<field>.+?) (?:of|for) (?:the )?(?<subject>.+)$/;
const PLACE = /^where is (?:the )?(?:city of )?(?<subject>.+?)(?: located)?$/;

// Only a field swaps in: "what about Brazil?" is a new subject, not the old one's field,
// and must not become "the brazil of Kenya".
const FIELD_WORD = /^(?:capital(?: city)?|currency(?: code)?|continent|population|time ?zone|tz|coordinates|location|languages?|calling code|phone code|dialling code|atomic (?:number|mass)|mass|symbol|chemical symbol|electron configuration|density|melting point|boiling point|group|block|electronegativity|discovery|synonyms?|antonyms?)$/;

function followUp(prior, asked) {
  const want = asked.replace(/^(?:the|a|an) /, '').trim();
  if (!FIELD_WORD.test(want)) return;
  const field = prior.match(FIELD);
  if (field) return `what is the ${want} of ${field.groups.subject}`;
  // "where is Nairobi" then "and the population?" — the subject is the city.
  const place = prior.match(PLACE);
  if (place) return `what is the ${want} of ${place.groups.subject}`;
}

/** A follow-up question, rebuilt as the previous one with another field. */
function followQuestion(text, turns) {
  const match = cleanQuestion(text).match(/^(?:and|what about|how about) (?:the |its |their )?(.+)$/);
  if (!match || turns.at(-3)?.role !== 'user') return;
  const rest = match[1];
  return followUp(cleanQuestion(turns.at(-3).text), rest)
    // "and the capital of Brazil?" names its own subject: only the conjunction goes.
    ?? (/\bof\b/.test(rest) ? rest : undefined);
}

const subject = q => q.replace(/^(?:(?:what|who) (?:is|was|are|were)|tell me about|explain|describe|define|definition of|meaning of) (?:the |an? )?/, '')
  .replace(/^(?:the )?(?:meaning|definition) of (?:the word )?/, '').replace(/^what does (?:the word )?(.+) mean$/, '$1');

function wordEntry(term) {
  return lookup('word', term) ?? (term.length > 4 && term.endsWith('s') ? lookup('word', term.slice(0, -1)) : undefined);
}

// High-confidence facts can be read directly. For open-ended questions, give
// the language model just the relevant passages, not an entire search index.
export async function knowledgeFor(db, turns, now = new Date(), zone = '') {
  const said = turns.at(-1).text.trim();
  // "and the currency?" is the previous question with its field swapped, so every reader
  // below sees a complete question instead of a fragment.
  const text = followQuestion(said, turns) ?? said;
  // The repaired question is computed at most once, and only when a first attempt found
  // nothing: the answerers each take a plausible reading of the same sentence.
  let repaired;
  const repair = () => {
    if (repaired === undefined) repaired = repairIntent(cleanQuestion(text)) ?? null;
    return repaired ?? undefined;
  };
  // The clock is the one reference answer that depends on "now", so it runs before
  // the guard that hands live questions to search.
  if (text.length <= 160) {
    const find = name => lookup('place', name);
    const clock = clockFor(text, find, now, zone, capitalOf);
    if (clock) return clock;
    const zoneAnswer = zoneFor(text, find, now, capitalOf);
    if (zoneAnswer) return zoneAnswer;
    // A clock question we cannot place (no city, no browser zone) should go to the
    // model unanswered rather than come back with a dictionary entry for "time".
    if (parseClock(text) || parseZone(text)) return;
  }
  // Two facts about one subject are answered together, before the single-fact readers
  // get a chance to answer only the second half.
  const compound = text.length <= 160 ? splitCompound(cleanQuestion(text)) : undefined;
  if (compound) {
    const parts = [];
    for (const part of compound) {
      const answer = await knowledgeFor(db, [{ role: 'user', text: part }], now, zone);
      if (!answer?.answer) break;
      parts.push(answer);
    }
    if (parts.length === 2) {
      return {
        answer: parts.map(part => part.answer).join('\n\n'),
        context: parts.map(part => part.context).filter(Boolean).join('\n') || undefined,
        label: parts[0].label,
        link: parts[0].link ?? parts[1].link,
      };
    }
  }
  // Distance and population use the same packed place records: coordinates for the
  // great-circle distance, the GeoNames population for the count.
  if (text.length <= 200) {
    // A country is not a city: "population of Kenya" must not answer for Kenda, India.
    const find = name => lookup('place', name, !!lookup('country', name, true));
    const geo = geoFor(text, find) ?? (repair() ? geoFor(repair(), find) : undefined);
    if (geo) return geo;
    // Same reasoning as the clock: an unanswerable "how far" is not a question about
    // the words "far" or "population".
    if (parseDistance(text) || parsePopulation(text)) return;
  }
  if (text.length > 420 || turns.some(t => t.context != null) || /[\n`<>]|https?:|^\/|\b(?:today|current(?:ly)?|latest|recent|live|news|now|my|your|rewrite|translate|write|poem|story|roleplay)\b/i.test(text)) return;
  let q = cleanQuestion(text);
  const question = /^(?:who|what|when|where|which|why|how|define|describe|compare|explain|tell me|meaning of|definition of|difference between|capital of|atomic number|chemical symbol|element|give me|is|does|can|are)\b/.test(q) || text.endsWith('?');
  if (!question && q.split(' ').length > 4) return;
  let fact = membership(q) ?? geography(q) ?? chemistry(q);
  // Country details, element properties and word relations come from the same pack,
  // one shard at a time.
  if (!fact) fact = countryFacts(q, lookup) ?? elementFacts(q, lookup) ?? relationFacts(q, lookup);
  // A misspelled intent word would otherwise fall through to glossary notes about the
  // words in the question ("capitl" → nothing, "capitol" → a building).
  if (!fact) {
    const fixed = repair();
    if (fixed) {
      const retried = membership(fixed) ?? geography(fixed) ?? chemistry(fixed)
        ?? countryFacts(fixed, lookup) ?? elementFacts(fixed, lookup) ?? relationFacts(fixed, lookup);
      if (retried) return { ...retried, context: `${retried.answer.replaceAll('**', '')} (the question was read as: ${fixed})` };
      q = fixed;
    }
  }
  if (fact) return { ...fact, context: fact.answer.replaceAll('**', '') };
  // These questions have a single, checkable answer. If the reference set does
  // not hold it, hand the question to the model unanswered: glossary notes about
  // the words "capital" or "atomic number" only mislead it.
  if (/^(?:(?:what|where|which)(?: city)? is )?(?:the )?(?:capital(?: city)?|currency|continent) (?:of|for|in) |^(?:what|which) currency (?:do|does|is) |^how (?:many|much) (?:protons|electrons|neutrons) |^(?:what is (?:the )?)?(?:chemical symbol|symbol|atomic number|number of protons|electron(?:ic)? configuration) (?:of|for|in) /.test(q)) return;
  // Authorship is not in the pack. "Who wrote Hamlet?" must not be answered with a
  // note defining a hamlet — the model knows who wrote it, the dictionary does not.
  if (/^who (?:wrote|painted|composed|invented|discovered|designed|founded|directed|authored|created)\b/.test(q)) return;
  // A country or element field the pack does not hold is not a question about the words
  // in it, for the same reason a missing capital is not.
  if (FACT_SHAPES.some(pattern => pattern.test(q))) return;

  const topic = subject(q);
  const phrase = ` ${q} `;
  const matches = (await subjectNotes(db)).map(item => {
    const terms = item.terms.filter(t => phrase.includes(` ${t} `));
    return { item, score: Math.max(0, ...terms.map(t => t === topic || t === q ? 1000 : t.length)) };
  }).filter(r => r.score).sort((a, b) => b.score - a.score);
  const best = matches[0];
  if (best?.score === 1000) {
    const { passage, topic: label, link } = best.item;
    return { answer: passage, label, link, context: passage };
  }
  if (!question) return;

  const entries = /^(?:capital(?: city)? of |meaning of life$)/.test(topic) || q.endsWith('meaning of life') ? undefined : wordEntry(topic);
  const definition = /^(?:define|meaning of|definition of|what does|what is (?:the )?(?:definition|meaning) of)\b/.test(q);
  const person = /^who (?:is|was) /.test(q) && entries?.[0].kind === 'person';
  if (entries && (definition || person || (entries.length === 1 && /^what (?:is|are) /.test(q) && entries[0].definition.length >= 34))) {
    const first = entries[0];
    const format = entry => `${entry.definition.replace(/[.; ]+$/, '')}.`;
    const answer = `**${first.word}** — ${format(first)}` + (definition && entries.length > 1 ? `\n\nAnother meaning: ${format(entries[1])}` : '');
    return { answer, context: answer.replaceAll('**', ''), label: first.open ? 'Open English WordNet' : 'WordNet 3.1', link: first.open ? 'https://en-word.net/' : 'https://wordnet.princeton.edu/' };
  }

  const notes = matches.slice(0, 3).map(({ item }) => item.passage);
  const words = topic.split(' ').slice(0, 34);
  for (let i = 0; i < words.length && notes.length < 3; i++) {
    if (words[i].length < 3 || /^(?:the|and|why|what|which|who|can|how|are|between|that|this|does|from|for|with|some|have|about|example|difference|work|using|simple|terms|explain|when|where|did|was|were|more|like|into|use|mean|word|important|many|much|give|make|tell|compare|than|their|they|country|city|continent|capital|currency|element|symbol|atom|atoms|protons|electrons|configuration)$/.test(words[i])) continue;
    for (let n = Math.min(5, words.length - i); n > 0; n--) {
      const term = words.slice(i, i + n).join(' ');
      if (matches.some(({ item }) => item.terms.some(t => ` ${t} `.includes(` ${term} `)))) { i += n - 1; break; }
      const hit = wordEntry(term);
      if (!hit || (n === 1 && (hit.length > 2 || hit[0].kind !== 'noun' || words[i].length < 4))) continue;
      const note = `${hit[0].word}: ${hit[0].definition}`;
      if (hit[0].definition.length > 24 && !notes.includes(note)) notes.push(note);
      i += n - 1;
      break;
    }
  }
  if (notes.length) return { context: notes.join('\n').slice(0, 1450) };
}
