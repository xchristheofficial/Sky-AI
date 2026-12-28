// Bounded typo tolerance. A one-letter slip in "capital of kenyaa" used to send the
// question to the language model; searching the sorted shard around the insertion
// point finds the intended term for a fraction of a millisecond.

// Optimal string alignment (Damerau-Levenshtein without full transposition repeats).
// Only ever asked "is this within n?", so it stops as soon as that is impossible.
export function distance(a, b, limit = 2) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = [];
  for (let i = 0; i <= a.length; i++) rows.push(new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) rows[i][0] = i;
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, rows[i - 2][j - 2] + 1);
      rows[i][j] = value;
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
  }
  return rows[a.length][b.length];
}

// Short words are too easy to turn into a different real word ("teh" -> "tea"), so a
// correction has to clear a length bar before it is allowed.
export function allowance(term) {
  if (term.length < 5) return 0;
  return term.length >= 9 ? 2 : 1;
}
