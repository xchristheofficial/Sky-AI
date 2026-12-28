import type { Turn } from '../types';

/** A fact the conversation already established, quoted back instead of re-answered. */
export function recall(turns: Turn[], query: string) {
  const ask = query.match(/^(?:what(?:'s| is| was)|(?:do you )?remember|can you recall) my ([\p{L} -]{1,40})[.?!]*$/iu);
  if (!ask) return;
  const key = ask[1].toLowerCase().trim().replace('favourite', 'favorite');
  const pattern = new RegExp(`\\bmy ${key.replace('favorite', 'favou?rite')} (?:is|was) ([^.,;!?\\n]{1,90})`, 'i');
  for (let i = turns.length - 2; i >= 0; i--) {
    const turn = turns[i];
    if (turn.role !== 'user') continue;
    const fact = turn.text.match(pattern) ?? (key === 'name' ? turn.text.match(/\bcall me ([\p{L}'-]+)/iu) : null);
    if (fact) return `You told me your ${key} is **${fact[1].trim().replace(/([*_`[\]])/g, '\\$1')}**.`;
  }
}

// Resolve verifiable numerical questions with decimal arithmetic, not token prediction.
