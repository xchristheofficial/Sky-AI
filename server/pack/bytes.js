// The shard format without a parser: one row per line, `term<TAB>json`, sorted by the
// UTF-8 bytes of the term. A binary search reads two line boundaries per step, so a
// lookup costs a handful of byte comparisons and one JSON.parse on a hit.

/** Where the row for `key` would be, and whether it is there. */
export function seek(data, key) {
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

/** The row that starts at `at`, term and parsed value included. */
export function row(data, at) {
  const tab = data.indexOf(9, at);
  const end = data.indexOf(10, tab);
  return {
    term: data.toString('utf8', at, tab),
    value: JSON.parse(data.toString('utf8', tab + 1, end)),
    end: end + 1,
  };
}

/** The parsed value of a row found by `seek`, or undefined. */
export const valueAt = (data, hit) => (hit.found ? JSON.parse(data.toString('utf8', hit.tab + 1, hit.end)) : undefined);
