import supabase from './db-client.js';
import { XMLParser } from 'fast-xml-parser';
import { extractFact, quote, rerank } from '../inference/evidence.js';
import { liveResult } from '../inference/live.js';
import { workspaceOf } from '../server/desktop-request.js';

export const maxDuration = 55;
const text = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replaceAll('&amp;', '&').replaceAll('&quot;', '"').replace(/&#(?:39|x27);|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n.replace(/^x/i, ''), /^x/i.test(n) ? 16 : 10)))).replace(/\s+/g, ' ').trim();
const termList = s => (s.toLowerCase().match(/[\p{L}\p{N}+#.]+/gu) || []).filter(v => v.length > 1 && !/^(?:the|and|can|you|which|what|for|who|when|where|why|how|about|into|please|give|find|tell|search|web|that|this|are|does|work|did|was|will|now|latest|today|news|recent|results|with|from|of|to|is|on|in|at|an|me|my|as|it|by|has|have|there|using|would|some|more)$/i.test(v));
const parse = new XMLParser({ ignoreAttributes: true, processEntities: false, trimValues: true });
const agent = 'SkyChat/1.0 (https://jhj3yo.vercel.app; interactive reference lookup)';

// All network destinations are fixed. Only the current search query is passed on,
// never file contents, the workspace identifier or the rest of the conversation.
async function lookup(base, params, xml = false) {
  const url = new URL(base);
  url.search = new URLSearchParams(params).toString();
  const reply = await fetch(url, { cache: 'no-store', headers: { 'User-Agent': agent, Accept: xml ? 'application/rss+xml, application/xml' : 'application/json' }, signal: AbortSignal.timeout(5500) });
  if (!reply.ok) throw new Error('Source unavailable');
  if (xml) return parse.parse(await reply.text());
  return reply.json();
}

function excerpt(content, terms, question = '') {
  const sentences = Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text(content)), s => s.segment.trim()).filter(s => s.length > 14);
  if (!sentences.length) return text(content).slice(0, 470);
  const scored = sentences.map((sentence, i) => {
    let score = terms.reduce((n, term) => n + Number(sentence.toLowerCase().includes(term)), i === 0 ? 2 : 1 / (i + 1));
    if (/\b(when|year|date|published)\b/i.test(question) && /\b\d{4}\b/.test(sentence)) score += 3;
    if (/\b(who|current)\b/i.test(question) && /\b(incumbent|currently|current|written by|authored by|directed by|discovered|invented|created|developed|designed|credited|serving as)\b/i.test(sentence)) score += 5;
    if (/\b(how (?:many|long|much|far|big|high|tall|old|fast|large)|distance|population)\b/i.test(question) && /\d{2,}/.test(sentence)) score += 4;
    if (/\b(far|distance|high|tall)\b/i.test(question) && /\b(km|mi|met[er]{2}s?|miles?|kilomet[er]{2}s?|feet|ft|au|light.years?)\b/i.test(sentence)) score += 6;
    if (/^why\b/i.test(question) && /\b(because|due to|reason|causes?|caused)\b/i.test(sentence)) score += 3;
    if (/\b(won|winner|champion|score)\b/i.test(question) && /\b(won|winner|champions?|defeated|victory|beat)\b/i.test(sentence)) score += 5;
    if (/\b(score|won|final)\b/i.test(question) && /\b(?:final|defeated|victory)\b/i.test(sentence) && /\d+[–-]\d+/.test(sentence)) score += 5;
    if (/\b(who|creator|inventor)\b/i.test(question) && /\b(began work on|created by|creator of|inventor of|designed by|developed by|founded by)\b/i.test(sentence)) score += 4;
    if (/\b(old|age)\b/i.test(question) && /\b(?:billion|million|thousand) years|\bborn\b/i.test(sentence)) score += 4;
    if (/\b(largest|biggest|smallest|highest|tallest|closest|fastest|longest)\b/i.test(question) && /\b(largest|biggest|smallest|highest|tallest|closest|fastest|longest)\b/i.test(sentence)) score += 5;
    if (/\bcapital\b/i.test(question) && /\bcapital(?: city)? (?:of|is|and|cities)\b/i.test(sentence)) score += 4;
    return { sentence, i, score };
  });
  const chosen = scored.sort((a, b) => b.score - a.score).slice(0, 2);
  const summary = chosen.slice().sort((a, b) => a.i - b.i).map(s => s.sentence).join(' ');
  if (summary.length <= 520) return summary;
  return chosen[0].sentence.length <= 520 ? chosen[0].sentence : chosen[0].sentence.slice(0, 515).replace(/\s+\S*$/, '') + '…';
}

async function reference(q, terms, question, titles) {
  const selector = titles ? { titles: titles.join('|'), redirects: 1 } : { generator: 'search', gsrsearch: q, gsrlimit: 6 };
  const result = await lookup('https://en.wikipedia.org/w/api.php', { action: 'query', ...selector, prop: 'extracts|info|pageprops', inprop: 'url', exintro: 1, explaintext: 1, exlimit: 'max', format: 'json', formatversion: 2 });
  return (result.query?.pages || []).sort((a, b) => a.index - b.index)
    .filter(p => p.extract && p.pageprops?.disambiguation == null && !/may refer to:/i.test(p.extract.slice(0, 100)) && !/\(disambiguation\)$/i.test(p.title))
    .map((page, i) => ({ title: page.title, url: page.fullurl, item: page.pageprops?.wikibase_item, snippet: excerpt(page.extract.slice(0, 5400), terms, question), weight: titles ? 6 : 4 - i * .5 }));
}

// Search the open web in addition to reference databases. Keep direct article
// URLs and the provider's actual descriptions, not generated link titles.
async function web(q, terms, question) {
  const feed = await lookup('https://www.bing.com/search', { format: 'rss', q }, true);
  const items = feed.rss?.channel?.item ?? [];
  return (Array.isArray(items) ? items : [items]).slice(0, 10).map((item, i) => {
    const title = text(item.title), url = String(item.link ?? '');
    const trusted = /^https:\/\/(?:[\w.-]+\.)?(?:gov|edu|ac\.uk|who\.int|britannica\.com|reuters\.com|apnews\.com|nasa\.gov|bbc\.com|un\.org)\//i.test(url);
    const body = text(item.description).replace(/^.{0,90}?\?\s*The short answer:\s*/i, '');
    return { title, url, snippet: excerpt(body, terms, question), trusted, weight: 5 - i * .45 + (trusted ? 4 : 0) };
  });
}

const proper = s => s.replace(/\b\p{L}/gu, c => c.toUpperCase()).replace(/\b(Of|And|The|In|On|By|For|To)\b/g, v => v.toLowerCase()).replace(/^the /, '').replace(/^(usa?|uk|uae|eu)$/i, v => v.toUpperCase());

// For short factual questions also search by entity and relationship. This
// avoids treating a leading word like “far” as the subject of the search.
function focus(clean) {
  const metric = clean.match(/^how (old|tall|high|long|far|big|deep|fast|large) (?:is|are) (?:the )?(.+)$/i);
  if (metric) {
    const field = ({ old: 'age', tall: 'height', high: 'height', long: 'length', far: 'distance', big: 'size', large: 'size', deep: 'depth', fast: 'speed' })[metric[1].toLowerCase()];
    const parts = metric[2].split(/ (?:away )?from /i);
    return { subject: parts[0], relation: field, query: parts[1] ? `${parts[0]} ${field} from ${parts[1]}` : `${field} of the ${parts[0]}` };
  }
  const birth = clean.match(/^when was (.+?) born$/i);
  if (birth) return { subject: birth[1], relation: 'birthday', query: birth[1] + ' date of birth' };
  const creator = clean.match(/^who (?:invented|designed|developed|created|founded|discovered) (?:the )?(.+)$/i);
  if (creator && !/\band (?:where|when|how|what|why|who)\b/i.test(clean)) {
    const field = /founded/i.test(clean) ? 'founder' : /discovered/i.test(clean) ? 'discoverer' : 'creator';
    return { subject: creator[1], relation: field, query: `${creator[1]} ${field}` };
  }
  const event = clean.match(/^(?:who won|winner of) (?:the )?(?:(last|most recent|latest) |((?:19|20)\d\d) )?([^?]+?)(?: (?:and |, ).*)?$/i);
  if (event && (event[1] || event[2])) {
    const year = event[2] || new Date().getUTCFullYear().toString();
    return { subject: `${year} ${event[3]}`, relation: 'event', query: `${event[3]} ${year} winner score`, year };
  }
  const rank = clean.match(/^(?:which is (?:the )?)?(?:largest|biggest|smallest|highest|tallest|closest|fastest|longest) (\w+) (?:of|in|on|to) (?:the |our )?(.+)$/i);
  if (rank) return { subject: rank[2], relation: 'rank', query: `${rank[1]}s by size ${rank[2]}`.replace('size', /fastest/i.test(clean) ? 'speed' : /closest/i.test(clean) ? 'distance' : /tallest|highest/i.test(clean) ? 'height' : 'size') };
}

// Direct title resolution remains available even when encyclopedia full-text
// search is overloaded. Resolve redirects and check dated, active statements.
async function namedPages(subject, relation, terms, question) {
  const name = proper(subject);
  const titles = new Set([name, subject]);
  if (relation === 'capital') titles.add(`Capital of ${name}`);
  if (relation === 'author') titles.add(`${name} (novel)`);
  if (relation === 'director') titles.add(`${name} (film)`);
  if (relation === 'ceo') { titles.add(name + ' Inc.'); titles.add(name + ', Inc.'); }
  if (relation === 'creator') titles.add(`${name} (programming language)`);
  if (relation === 'event') titles.add(`${name} final`);
  if (relation === 'age') titles.add('Age of the ' + subject.toLowerCase());
  const pages = await reference(name, terms, question, [...titles]);
  if (!relation) return pages;
  if (relation === 'event') return pages.map(p => ({ ...p, weight: 20, edition: true }));
  const item = pages.find(p => relation === 'ceo' && /\b(company|corporation|business|inc\.)\b/i.test(p.snippet)) ?? pages.find(p => relation === 'author' && /\b(?:novel|book)\b/i.test(p.snippet)) ?? pages.find(p => p.title.toLowerCase() === name.toLowerCase()) ?? pages[0];
  if (!item?.item || !/^Q\d+$/.test(item.item)) return pages;
  const property = { ceo: 'P169', capital: 'P36', president: 'P35', 'prime minister': 'P6', population: 'P1082', height: /\b(mountain|mount|peak)\b/i.test(item.title + ' ' + item.snippet) ? 'P2044' : 'P2048', length: 'P2043', age: 'P569', birthday: 'P569', author: 'P50', director: 'P57', artist: 'P170', founder: 'P112', discoverer: 'P61', creator: /\(programming language\)/i.test(item.title) ? 'P287' : 'P170' }[relation];
  if (!property) return pages;
  try {
    const endpoint = 'https://www.wikidata.org/w/api.php';
    const claims = async key => (await lookup(endpoint, { action: 'wbgetclaims', entity: item.item, property: key, format: 'json' })).claims?.[key] || [];
    const entries = (await claims(property)).filter(c => c.rank !== 'deprecated' && !c.qualifiers?.P582 && c.mainsnak.datavalue && !(Date.parse(c.qualifiers?.P580?.[0]?.datavalue?.value?.time?.slice(1)) > Date.now()));
    const current = entries.filter(c => c.rank === 'preferred');
    const statements = current.length ? current : entries;
    if (statements.length !== 1) return pages;
    const statement = statements[0], value = statement.mainsnak.datavalue.value;
    const url = `https://www.wikidata.org/wiki/${item.item}#${property}`;
    const report = (field, snippet) => [{ title: item.title + ' · ' + field, snippet, url, weight: 35, direct: quote(snippet) }, ...pages];
    if (property === 'P569' && value.precision >= 11 && /^\+\d{4}-/.test(value.time)) {
      const birth = new Date(value.time.slice(1));
      const date = birth.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
      if (relation === 'birthday') return report('Date of birth', `${item.title} was born on ${date}.`);
      const now = new Date();
      const age = now.getUTCFullYear() - birth.getUTCFullYear() - Number(now.toISOString().slice(5, 10) < birth.toISOString().slice(5, 10));
      if (age > 0 && age < 120 && !(await claims('P570')).length) return report('Date of birth', `${item.title} is ${age} years old as of ${now.toISOString().slice(0, 10)}. Date of birth: ${date}.`);
      return pages;
    }
    if (relation === 'height' || relation === 'length') {
      const metres = Number(value.amount) * ({ Q11573: 1, Q174728: .01, Q828224: 1000, Q3710: .3048 })[value.unit?.split('/').pop()];
      if (!Number.isFinite(metres) || metres <= 0) return pages;
      const field = property === 'P2044' ? 'Elevation above sea level' : relation === 'length' ? 'Length' : 'Height';
      return report(field, `${field} of ${item.title}: ${metres.toLocaleString('en-US')} m (about ${(metres / .3048).toLocaleString('en-US', { maximumFractionDigits: 1 })} ft).`);
    }
    if (relation === 'population') {
      const year = statement.qualifiers?.P585?.[0]?.datavalue?.value?.time?.slice(1, 5);
      if (!year || !Number.isFinite(Number(value.amount))) return pages;
      const snippet = `Wikidata lists ${Number(value.amount).toLocaleString('en-US')} people in ${item.title} in ${year}.`;
      pages.unshift({ title: item.title + ' · Population', snippet, url, weight: 30, direct: quote(snippet) });
      return pages;
    }
    if (!/^Q\d+$/.test(value.id)) return pages;
    const label = await lookup(endpoint, { action: 'wbgetentities', ids: value.id, props: 'labels', languages: 'en', format: 'json' });
    const person = text(label.entities?.[value.id]?.labels?.en?.value);
    if (!person) return pages;
    const credit = { author: 'Author', director: 'Director', artist: 'Artist', founder: 'Founder', discoverer: 'Discoverer', creator: property === 'P287' ? 'Designer' : 'Creator' }[relation];
    if (credit) {
      if (/\b(?:and (?:who|where|when|what|how|why)|in what year|published|released)\b/i.test(question)) return pages;
      return report(credit, `${credit} of ${item.title}: ${person}.`);
    }
    const role = relation === 'ceo' ? 'CEO' : relation;
    const office = relation === 'president' ? 'head of state' : relation === 'prime minister' ? 'head of government' : role;
    const snippet = `Wikidata lists ${person} as the ${office} of ${item.title}.`;
    pages.unshift({ title: `${item.title} · ${office}`, url, snippet, weight: 17, fact: { person, role, office, title: item.title } });
  } catch { /* The named pages still provide a primary search passage. */ }
  return pages;
}

async function instant(q, terms) {
  const result = await lookup('https://api.duckduckgo.com/', { format: 'json', no_html: 1, skip_disambig: 1, q });
  const hits = [];
  if (result.AbstractURL && result.AbstractText) hits.push({ title: result.Heading, url: result.AbstractURL, snippet: excerpt(result.AbstractText, terms), weight: 4 });
  for (const item of (result.Results || []).slice(0, 2)) if (item.FirstURL) hits.push({ title: item.Text, url: item.FirstURL, snippet: result.AbstractText || item.Text, weight: 1 });
  return hits;
}

async function headlines(q, current) {
  const locale = { hl: 'en-US', gl: 'US', ceid: 'US:en' };
  const feed = await lookup('https://news.google.com/rss' + (q ? '/search' : ''), q ? { q, ...locale } : locale, true);
  const items = feed.rss?.channel?.item ?? [];
  return (Array.isArray(items) ? items : [items]).slice(0, 16).map((item, i) => {
    const title = text(item.title);
    const date = Date.parse(item.pubDate);
    const issued = Number.isFinite(date) ? new Date(date).toISOString().slice(0, 10) : '';
    const days = Math.max(0, (Date.now() - date) / 86400000);
    return { title, url: item.link, headline: true, days, issued, snippet: `Headline${issued ? ' · ' + issued : ''}: ${title}`, weight: (current ? 9 - Math.min(18, days * .7) : -3) - i * .2 };
  }).filter(r => r.issued && r.days < (current ? 32 : 365));
}

async function docs(q) {
  const result = await lookup('https://developer.mozilla.org/api/v1/search', { locale: 'en-US', q });
  return (result.documents || []).filter(d => /^\/en-US\/docs\/(?:Web|Learn)/i.test(d.mdn_url)).slice(0, 4).map((d, i) => {
    const sample = text(d.highlight?.body?.[0]).replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    const snippet = (text(d.summary) + ' ' + sample).trim().slice(0, 540);
    return { title: d.title + ' · MDN', url: 'https://developer.mozilla.org' + d.mdn_url, snippet, weight: 8 - i };
  });
}

async function research(q) {
  const result = await lookup('https://api.crossref.org/works', { 'query.bibliographic': q, rows: 4, select: 'title,URL,abstract,issued,container-title' });
  return (result.message?.items || []).map(p => ({ title: p.title?.[0], url: p.URL, snippet: text(p.abstract) || `${p['container-title']?.[0] || 'Research article'} · ${p.issued?.['date-parts']?.[0]?.[0] || ''}`, weight: 3 }));
}

const present = (hits, answer) => ({ results: hits.slice(0, 5).map(({ title, snippet, url }) => ({ title, snippet, url })), answer });

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Sky-Workspace');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const id = workspaceOf(req) || undefined;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return res.status(401).json({ error: 'Reopen Sky to search.' });
    const { data, error } = await supabase.from('sky_workspaces').select('id').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return res.status(401).json({ error: 'Reopen Sky to search.' });
    const raw = typeof req.body?.query === 'string' ? req.body.query.replace(/\s+/g, ' ').trim().slice(0, 700) : '';
    if (!raw) return res.status(400).json({ error: 'Enter a search topic.' });
    const question = raw.replace(/^(?:(?:please |can you |could you |would you )|(?:search|look up|find)(?: the web| online)?(?: for)?\s*:?\s+)+/i, '').replace(/^(who|what)['’]s /i, '$1 is ').trim() || raw;
    const live = await liveResult(lookup, question).catch(() => undefined);
    if (live) return res.status(200).json(live);
    const clean = question.replace(/^(?:(?:what|who) (?:is|are)|tell me about|give me|explain|show me|define) (?:the )?/i, '').replace(/[?.!]+$/, '').replace(/,? (?:in (?:simple terms|one sentence|detail|plain english)|please|right now|today|currently)$/i, '').trim() || question;
    const work = clean.match(/^(?:who (wrote|authored|composed|directed|painted)|author of) (?:the (?:book|novel|film|movie|song) )?(.+?)(?:[, ]+and (?:when|where|how|what)\b.*)?$/i);
    const role = clean.match(/^(?:current )?(ceo|chief executive officer|president|prime minister|capital(?: city)?|population) (?:of|at|for|in) (?:the )?([\p{L}\d &.'-]{2,70})$/iu);
    const relation = role ? role[1].toLowerCase().replace('chief executive officer', 'ceo').replace('capital city', 'capital') : work ? (/directed/i.test(work[1]) ? 'director' : 'author') : '';
    const subject = (role?.[2] || work?.[2] || clean).replace(/^["“]|["”]$/g, '');
    const terms = [...new Set(termList(work ? subject : clean))].filter(t => !/^(?:do|headlines?|trending|updates?|right|top|current|currently|newest|live|latest|worldwide|breaking)$/.test(t)).slice(0, 14);
    const query = (work ? `${subject} ${relation === 'author' ? 'novel author' : 'film director'}` : terms.join(' ') || clean).slice(0, 210);
    const recent = /\b(news|recent|current(?:ly)?|latest|live|today|this week|this month|yesterday|right now|updates?|headlines|trending)\b/i.test(raw);
    const isCode = /\b(js|web development|node|vue|css|html|mdn|react|javascript|typescript|dom|browser|array|function|fetch api|flexbox|http)\b/i.test(raw);
    const news = /\b(news|headlines|trending|latest updates)\b/i.test(raw) && !/\b(?:compare|why|who|when|how (?:much|many)|analy[sz]e|explain|summari[sz]e)\b/i.test(question);
    const tasks = [web(question, terms, question)];
    if (!news || terms.length) tasks.push(reference(query, terms, question), instant(clean, terms));
    if (recent || role) tasks.push(headlines(terms.length ? query : '', true));
    if (!news && !recent && query.toLowerCase() !== clean.toLowerCase()) tasks.push(web(query, terms, question));
    if (!news && subject.length <= 92 && !/[|<>]/.test(subject)) tasks.push(namedPages(subject, relation, terms, question));
    if (isCode) tasks.push(docs(query), docs(question));
    if (/\b(papers?|study|studies|research|science|clinical|doi|journal)\b/i.test(raw)) tasks.push(research(query));
    const sources = await Promise.allSettled(tasks);
    if (!sources.some(row => row.status === 'fulfilled')) throw new Error('Search unavailable');
    const hits = sources.flatMap(r => r.status === 'fulfilled' ? r.value : []).map(hit => {
      const title = text(hit.title).slice(0, 180);
      const snippet = text(hit.snippet).slice(0, 540);
      const matches = terms.filter(w => (title + ' ' + snippet).toLowerCase().includes(w));
      const match = matches.reduce((sum, w) => sum + (title.toLowerCase().includes(w) ? 2 : 1), 0);
      const exact = title.toLowerCase().replace(/ \([^)]+\)$/, '') === subject.toLowerCase();
      const relevant = !terms.length || hit.direct || hit.fact || matches.length >= Math.min(3, Math.ceil(terms.length / 3));
      const score = relevant ? hit.weight + match + (exact && !recent ? 4 : 0) - (hit.headline && !news ? 6 : 0) : -100;
      return { ...hit, title, snippet, url: String(hit.url || '').replaceAll('&amp;', '&'), score };
    }).sort((a, b) => b.score - a.score);
    const found = [], unique = new Set();
    for (const hit of hits) {
      if (found.length === 16) break;
      const { title, url, snippet, score } = hit;
      if (!Number.isFinite(score) || score < -4 || !title || !snippet || !/^https:\/\//i.test(url) || !URL.canParse(url) || url.length > 2500 || unique.has(url) || unique.has(title.toLowerCase())) continue;
      if (relation === 'capital' && /\bcapital (?:punishment|gains|markets?)\b/i.test(title)) continue;
      if (/\bdefinition (?:and|&) meaning\b/i.test(title) && !/\b(define|mean|definition|meaning)\b/i.test(question)) continue;
      unique.add(url); unique.add(title.toLowerCase());
      found.push(hit);
    }
    if (news) {
      const stories = found.filter(s => s.headline && s.days <= (/today/i.test(question) ? 1.5 : 14)).slice(0, 5);
      if (stories.length) return res.status(200).json(present(stories, stories.map((s, i) => `- ${quote(s.title)} · ${s.issued} [${i + 1}]`).join('\n')));
    }
    if (found[0]?.direct) return res.status(200).json(present([found[0]], found[0].direct + ' [1]'));
    const evidence = await rerank(question, found).catch(() => found);
    const fact = evidence.find(s => s.fact);
    if (fact) {
      const { person, title, role: label } = fact.fact;
      const confirmation = evidence.find(s => s !== fact && (s.snippet + ' ' + s.title).toLowerCase().includes(person.toLowerCase()) && (s.snippet + ' ' + s.title).toLowerCase().includes(label.toLowerCase()) && !/\b(former|previous|ousted|ex-CEO)\b/i.test(s.title));
      if (confirmation || label === 'capital') {
        const answer = label === 'capital' ? `The capital of ${quote(title)} is **${quote(person)}**.` : `**${quote(person)}** is the ${label} of ${quote(title)}.`;
        return res.status(200).json(present(confirmation ? [fact, confirmation] : [fact], answer + (confirmation ? ' [1] [2]' : ' [1]')));
      }
    }
    const selected = evidence.slice(0, 5);
    if (selected.length && !recent && !role && !work && /^(?:what is|who is|define)\b/i.test(question) && !/\b(speed|mass|height|distance|volume|weight|size|rate|date|temperature|length|age|cost|value)\b/i.test(question)) {
      const definition = selected.find(row => row.item && row.title.toLowerCase() === clean.toLowerCase());
      if (definition) {
        const sentence = Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(definition.snippet))[0]?.segment.trim();
        if (sentence && /\b(?:is|was|are|were|refers to)\b/i.test(sentence) && /[.!]$/.test(sentence)) return res.status(200).json(present(selected, quote(sentence) + ` [${selected.indexOf(definition) + 1}]`));
      }
    }
    const pricing = /\b(?:price|stock|exchange rate|weather|temperature|forecast)\b/i.test(raw) && /\b(?:today|latest|current|now|live)\b/i.test(raw);
    if (pricing || news || selected.length && selected.every(s => s.headline)) return res.status(200).json(present(selected, 'I couldn’t confirm a timely answer from the available sources.'));
    const answer = await extractFact(question, selected).catch(() => undefined);
    return res.status(200).json(present(selected, answer));
  } catch (e) {
    console.error('Web lookup failed:', e.name);
    return res.status(503).json({ error: 'Online search is temporarily unavailable. Retry or turn off Search to ask Sky directly.' });
  }
}
