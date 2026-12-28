// CPU-only retrieval models. The external model host receives no query text.
// The cross-encoder compares a question with a whole passage, not just its terms.
// The reader can only select literal spans, and has an explicit no-answer class.
import { tmpdir } from 'node:os';

let ranker, reader;
async function load(reading) {
  const { env, AutoTokenizer, AutoModelForSequenceClassification, AutoModelForQuestionAnswering } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.cacheDir = tmpdir() + '/sky-rank';
  const name = reading ? 'onnx-community/roberta-base-squad2-ONNX' : 'Xenova/ms-marco-MiniLM-L-6-v2';
  const Model = reading ? AutoModelForQuestionAnswering : AutoModelForSequenceClassification;
  const config = {
    revision: reading ? '6d1aeed784b6386659454d3be72de76fad8b73db' : 'a09144355adeed5f58c8ed011d209bf8ee5a1fec',
    dtype: 'q8', session_options: { intraOpNumThreads: 2, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false },
  };
  const [tokens, model] = await Promise.all([AutoTokenizer.from_pretrained(name, config), Model.from_pretrained(name, config)]);
  return { tokens, model };
}

function deadline(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Reader busy')), ms); })]).finally(() => clearTimeout(timer));
}

export async function rerank(question, hits) {
  if (!hits.length) return hits;
  ranker ??= load(false).catch(error => { ranker = undefined; throw error; });
  const { tokens, model } = await deadline(ranker, 6000);
  for (let i = 0; i < hits.length; i += 6) {
    const batch = hits.slice(i, i + 6);
    const input = tokens(batch.map(() => question), { text_pair: batch.map(r => r.title + '. ' + r.snippet), padding: true, truncation: true, max_length: 210 });
    const { logits } = await model(input);
    for (let j = 0; j < batch.length; j++) {
      const row = batch[j];
      row.relevance = logits.data[j];
      row.score += 2.4 * row.relevance;
    }
  }
  return hits.filter(h => h.relevance >= -3 || h.score >= 5).sort((a, b) => b.score - a.score);
}

export const quote = value => value.replace(/([\\*_`[\]<>])/g, '\\$1');
const simple = str => str.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export async function extractFact(question, hits) {
  const candidates = hits.filter(s => !s.headline && s.snippet.length > 24 && (s.relevance ?? 1) > 0).slice(0, 4);
  if (!candidates.length || !/^(?:who|where|when|which|what|how (?:old|long|tall|many|much|high|far|large|big|deep|fast))\b/i.test(question) || question.length > 180 || /\b(?:compare|list|explain|describe|summari[sz]e|difference|top \d+|give me|and (?:who|where|when|what|why|how|which))\b|\?.+\?/i.test(question)) return;
  reader ??= load(true).catch(error => { reader = undefined; throw error; });
  const { tokens, model } = await deadline(reader, 8000);
  const input = tokens(candidates.map(() => question), { text_pair: candidates.map(s => s.snippet), padding: true, truncation: true, max_length: 256 });
  const { start_logits: starts, end_logits: ends } = await model(input);
  const matches = [];
  for (const [index, ids] of input.input_ids.tolist().entries()) {
    const row = candidates[index];
    // RoBERTa pair: <s> question </s></s> passage </s>. Never draw a span
    // from the question, a source title, a date prefix, or padding tokens.
    const start = ids.findIndex(n => Number(n) === tokens.sep_token_id) + 2;
    const end = ids.findIndex((n, i) => i >= start && Number(n) === tokens.sep_token_id);
    const a = starts[index].data, b = ends[index].data;
    let confidence = 0, left = -1, right = -1;
    for (let i = start; i < end; i++) for (let k = i; k < Math.min(end, i + 32); k++) {
      const margin = a[i] + b[k] - a[0] - b[0];
      if (margin > confidence) { confidence = margin; left = i; right = k + 1; }
    }
    if (left < 0) continue;
    const span = tokens.decode(ids.slice(left, right), { skip_special_tokens: true }).trim().replace(/[;.,:]+$/, '');
    const key = simple(span);
    if (!key || span.length > 125 || !row.snippet.includes(span) || /\.\.\.|https?:|\?|…|^[–—-]|[–—-]$/.test(span) || simple(question).includes(key)) continue;
    const position = row.snippet.indexOf(span);
    if (/[\p{L}\d]/u.test(row.snippet[position + span.length] ?? '') || /[\p{L}\d]/u.test(row.snippet[position - 1] ?? '')) continue;
    if (/^(?:how (?:many|old|far|high|tall|long|fast)|when)\b/i.test(question) && !/[\d]|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|million|billion)\b/i.test(span)) continue;
    matches.push({ row, span, key, confidence, strength: confidence + Math.min(9, row.relevance ?? 0) * .6 + Math.min(10, row.score / 10) });
  }
  for (const m of matches) {
    m.other = matches.find(o => o.key === m.key && o.row !== m.row && new URL(o.row.url).hostname !== new URL(m.row.url).hostname);
    if (m.other) m.strength += 3;
  }
  const [best, second] = matches.sort((a, b) => b.strength - a.strength);
  if (!best || best.confidence < (best.other ? 1 : 3) || best.strength < 6) return;
  if (!best.other && second && second.key !== best.key && !second.key.includes(best.key) && !best.key.includes(second.key) && best.strength - second.strength < 1.6) return;
  const { row, span } = best;
  const sentence = Array.from(new Intl.Segmenter('en', { granularity: 'sentence' }).segment(row.snippet), x => x.segment.trim()).find(s => s.includes(span));
  let answer = `**${quote(span)}**`;
  // Retain units, qualifications and event dates instead of presenting a
  // detached number. Avoid returning a truncated search extract as a sentence.
  if (sentence && sentence.length < 340 && !/\.\.\.|…|^\W*(?:it|he|she|they|this|that|these|however|in contrast)\b/i.test(sentence) && /[.!?]$/.test(sentence)) {
    const at = sentence.indexOf(span);
    answer = quote(sentence.slice(0, at)) + answer + quote(sentence.slice(at + span.length));
  } else if (/^(?:what (?:is|are)|how (?:much|many|far|tall|old))\b/i.test(question) && (/^\d[\d.,]*$/.test(span) || span.split(' ').length > 6)) return;
  hits.splice(hits.indexOf(row), 1);
  hits.unshift(row);
  return answer + ' [1]' + (best.other ? ` [${hits.indexOf(best.other.row) + 1}]` : '');
}
