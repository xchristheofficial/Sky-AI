// Latin letters that Unicode does not decompose into an ASCII letter plus a mark. Without
// this map "Ðà Lạt" folds to "ða lat" — a key nobody types — and the row lands in the `_`
// shard while the person typing "Da Lat" looks in `d`, so the place is unreachable.
const SPECIAL = new Map(Object.entries({
  đ: 'd', ð: 'd', ħ: 'h', ı: 'i', ĸ: 'k', ł: 'l', ŋ: 'n', ø: 'o', ŧ: 't', þ: 'th',
  æ: 'ae', œ: 'oe', ß: 'ss',
}));

/** Fold the letters NFKD leaves alone, so a name is findable by its plain spelling. */
export const foldSpecial = text => String(text).replace(/[đðħıĸłŋøŧþæœß]/gi, letter => SPECIAL.get(letter.toLowerCase()) ?? letter);
