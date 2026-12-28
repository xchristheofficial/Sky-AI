/** The first sentences of a document, for "summarise this" without a model call. */
export function highlights(source: string, n: number) {
  const sentences = Array.from(new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(source), s => s.segment.trim()).filter(s => s.length > 16);
  if (sentences.length < 5) return;
  const counts = new Map<string, number>();
  const words = sentences.map(sentence => new Set(sentence.toLowerCase().match(/\p{L}{4,}/gu)?.filter(w => !/^(that|this|with|about|there|into|from|they|were|have|been|will|what|than|each|when|your|which|their|some|also|more|these|then|such|would|should|could|where|while|other|only)$/.test(w))));
  for (const row of words) for (const word of row) counts.set(word, (counts.get(word) ?? 0) + 1);
  const ranked = words.map((row, i) => ({ i, weight: Array.from(row).reduce((total, word) => total + Math.log(1 + (counts.get(word) ?? 0)), 0) / Math.pow(row.size + 1, .72) }));
  const best = ranked.sort((a, b) => b.weight - a.weight).slice(0, Math.min(n, Math.ceil(sentences.length / 3))).sort((a, b) => a.i - b.i);
  return '**Key points**\n\n' + best.map(({ i }) => '- ' + sentences[i].replace(/^[*#>-]+\s*/, '')).join('\n\n');
}

// Resolve short follow-ups only against a previous public search. Never send
// attached documents, ordinary chat history or custom instructions to a search engine.
