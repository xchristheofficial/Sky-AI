import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { clockFor, parseClock } from './clock.js';
import { geoFor, parseDistance, parsePopulation } from './geo.js';

// Immutable reference snapshot. Rows are sorted by UTF-8 key (type:term<TAB>JSON).
// Search the shared byte buffer in place; only parse the entries a question needs.
// Sources, versions, transformations and licences: public/knowledge-credits.txt.
let library;
// Built by `npm run build:knowledge`; absent in a bare checkout. A missing pack
// must degrade to "no reference notes", never to a thrown error on every request.
function packed() {
  if (library === undefined) {
    try {
      library = gunzipSync(readFileSync(join(process.cwd(), 'server', 'knowledge.gz')));
    } catch {
      library = null;
      console.warn('Sky reference pack not found. Run `npm run build:knowledge` to answer factual questions locally.');
    }
  }
  return library ?? undefined;
}
const normalize = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function lookup(type, term) {
  if (!term || term.length > 100) return;
  const data = packed();
  if (!data) return;
  const key = Buffer.from(`${type}:${term}`);
  let left = 0, right = data.length;
  while (left < right) {
    const mid = (left + right) >>> 1;
    const start = mid ? data.lastIndexOf(10, mid - 1) + 1 : 0;
    const tab = data.indexOf(9, start);
    const cmp = data.compare(key, 0, key.length, start, tab);
    if (cmp > 0) right = start;
    else {
      const end = data.indexOf(10, tab);
      if (cmp === 0) return JSON.parse(data.toString('utf8', tab + 1, end));
      left = end + 1;
    }
  }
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
  // A town named Earth or Mars is not usually the subject of “Where is Earth?”.
  const meanings = lookup('word', name);
  if (meanings && !q.includes('city of ') && !meanings.some(s => /\b(?:city|capital|town|village|port|municipality|seaport|resort|metropolis|borough|suburb)\b/i.test(s.definition))) return;
  const where = p => [p.region, p.country].filter(Boolean).join(', ');
  const [place, next] = places;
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

const cleanQuestion = text => normalize(text.replace(/\b(?:[a-z]\.)+[a-z]\b\.?/gi, token => token.replaceAll('.', ''))
  .replace(/\b(what|where|who)[’']s\b/gi, '$1 is').replace(/[’']s\b/gi, ' s'))
  .replace(/^(?:please |can you |could you |would you )+/, '').replace(/ please$/, '')
  .replace(/^(?:who (?:is|was) )?(?:the )?author of /, 'who wrote ');
const subject = q => q.replace(/^(?:(?:what|who) (?:is|was|are|were)|tell me about|explain|describe|define|definition of|meaning of) (?:the |an? )?/, '')
  .replace(/^(?:the )?(?:meaning|definition) of (?:the word )?/, '').replace(/^what does (?:the word )?(.+) mean$/, '$1');

function wordEntry(term) {
  return lookup('word', term) ?? (term.length > 4 && term.endsWith('s') ? lookup('word', term.slice(0, -1)) : undefined);
}

// High-confidence facts can be read directly. For open-ended questions, give
// the language model just the relevant passages, not an entire search index.
export async function knowledgeFor(db, turns, now = new Date(), zone = '') {
  const text = turns.at(-1).text.trim();
  // The clock is the one reference answer that depends on "now", so it runs before
  // the guard that hands live questions to search.
  if (text.length <= 160) {
    const clock = clockFor(text, name => lookup('place', name), now, zone);
    if (clock) return clock;
    // A clock question we cannot place (no city, no browser zone) should go to the
    // model unanswered rather than come back with a dictionary entry for "time".
    if (parseClock(text)) return;
  }
  // Distance and population use the same packed place records: coordinates for the
  // great-circle distance, the GeoNames population for the count.
  if (text.length <= 200) {
    const geo = geoFor(text, name => lookup('place', name));
    if (geo) return geo;
    // Same reasoning as the clock: an unanswerable "how far" is not a question about
    // the words "far" or "population".
    if (parseDistance(text) || parsePopulation(text)) return;
  }
  if (text.length > 420 || turns.some(t => t.context != null) || /[\n`<>]|https?:|^\/|\b(?:today|current(?:ly)?|latest|recent|live|news|now|my|your|rewrite|translate|write|poem|story|roleplay)\b/i.test(text)) return;
  let q = cleanQuestion(text);
  const follow = q.match(/^(?:and|what about|how about) (.+)$/);
  if (follow && turns.at(-3)?.role === 'user') {
    const prior = cleanQuestion(turns.at(-3).text);
    const prefix = prior.match(/^(.*?\b(?:capital|currency|continent|atomic number|chemical symbol|symbol) (?:of|for) |where is |who wrote |define )/);
    if (prefix) q = prefix[1] + follow[1];
  }
  const question = /^(?:who|what|when|where|which|why|how|define|describe|compare|explain|tell me|meaning of|definition of|difference between|capital of|atomic number|chemical symbol|element|give me|is|does|can|are)\b/.test(q) || text.endsWith('?');
  if (!question && q.split(' ').length > 4) return;
  const fact = geography(q) ?? chemistry(q);
  if (fact) return { ...fact, context: fact.answer.replaceAll('**', '') };
  // These questions have a single, checkable answer. If the reference set does
  // not hold it, hand the question to the model unanswered: glossary notes about
  // the words "capital" or "atomic number" only mislead it.
  if (/^(?:(?:what|where|which)(?: city)? is )?(?:the )?(?:capital(?: city)?|currency|continent) (?:of|for|in) |^(?:what|which) currency (?:do|does|is) |^how (?:many|much) (?:protons|electrons|neutrons) |^(?:what is (?:the )?)?(?:chemical symbol|symbol|atomic number|number of protons|electron(?:ic)? configuration) (?:of|for|in) /.test(q)) return;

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
