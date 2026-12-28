// Arithmetic without `eval`: a tokeniser and a recursive-descent parser over Decimal, so an
// expression from a stranger can only ever be numbers and the six operators. Same grammar as
// the browser's quick answers — + - * / ^ ! √ and parentheses, with the words people use
// ("times", "plus", "squared") folded first.
import { Num, show } from './number.js';

// Numbers people write as words: "1 million divided by 7" is a sum, and "half of 40" is
// multiplication. Expanded before the operators are folded, because the scaling word sits
// between the digits and the operator.
const SCALES = { thousand: 1000, million: 1e6, billion: 1e9, trillion: 1e12 };
const FRACTIONS = { half: 2, third: 3, quarter: 4 };

export function words(text) {
  return text
    // "half of 40" is 40 divided by two — the amount follows the word, so it moves forward.
    .replace(/\b(?:(?:a|one|two|three) )?(half|third|quarter)s? of\s+(.+)$/i, (_, word, amount) => {
      const rest = amount.trim();
      return /^[\d.]+$/.test(rest) ? `${rest}/${FRACTIONS[word.toLowerCase()]}` : `(${rest})/${FRACTIONS[word.toLowerCase()]}`;
    })
    .replace(/\b(?:double|twice)\s+(.+)$/i, '2*($1)')
    .replace(/\b(?:triple|thrice)\s+(.+)$/i, '3*($1)')
    .replace(/\b(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion)\b/gi,
      (_, amount, word) => new Num(amount).times(SCALES[word.toLowerCase()]).toString());
}

/** Fold the words and symbols people type into the six operators. */
export function fold(text) {
  return text
    .replace(/\bplus\b/gi, '+').replace(/\bminus\b/gi, '-')
    .replace(/\bmultiplied by\b|\btimes\b|×/gi, '*').replace(/(\d)\s*x(?=\s*\d)/gi, '$1*')
    .replace(/\bdivided by\b|÷/gi, '/')
    .replace(/\bsquared\b|²/gi, '^2').replace(/\bcubed\b|³/gi, '^3')
    .replace(/(?:the )?square root of|\bsqrt\b|√/gi, '√')
    .replace(/\bto the power of\b/gi, '^')
    .replace(/√\s+/g, '√')
    .trim();
}

const TOKEN = /[\d.]+|[()+*/^!√-]/g;

/**
 * Evaluate a folded expression.
 * @returns {{ value: import('decimal.js').Decimal, exact: boolean }|undefined}
 */
export function evaluate(source) {
  const text = source.replace(/\s+/g, '');
  if (!text || text.length > 1000) return undefined;
  if (!/^[\d.+*/^()!√-]+$/.test(text)) return undefined;
  if (!/[\d)]\s*[+*/^!-]|√/.test(text)) return undefined;

  const tokens = text.match(TOKEN) ?? [];
  let at = 0;

  const atom = () => {
    const token = tokens[at++];
    if (token === '√') return atom().sqrt();
    if (token === '(') {
      const value = sum();
      return tokens[at++] === ')' ? value : new Num(NaN);
    }
    return new Num(token && /^\d*\.?\d+$/.test(token) ? token : NaN);
  };

  const power = () => {
    if (tokens[at] === '-') { at++; return power().negated(); }
    if (tokens[at] === '+') { at++; return power(); }
    const n = atom();
    if (tokens[at] === '!') {
      at++;
      if (!n.isInteger() || n.isNegative() || n.gt(100)) return new Num(NaN);
      let product = new Num(1);
      for (let i = 2; i <= n.toNumber(); i++) product = product.times(i);
      return product;
    }
    if (tokens[at] === '^') { at++; const exponent = power(); return exponent.abs().lte(10000) ? n.pow(exponent) : new Num(NaN); }
    return n;
  };

  const product = () => {
    let n = power();
    while (tokens[at] === '*' || tokens[at] === '/') n = tokens[at++] === '*' ? n.times(power()) : n.div(power());
    return n;
  };

  const sum = () => {
    let n = product();
    while (tokens[at] === '+' || tokens[at] === '-') n = tokens[at++] === '+' ? n.plus(product()) : n.minus(product());
    return n;
  };

  const value = sum();
  if (at !== tokens.length || !value.isFinite()) return undefined;
  return { value, exact: value.isInteger() };
}

/**
 * Answer an arithmetic question, with the reading of it shown so the working can be checked.
 * @returns {string|undefined}
 */
const strip = text => text.replace(/^(?:(?:please|what(?:['’]s| is)|how much is|solve|compute|calculate|evaluate|the value of|the answer to)[:\s]+)+/i, '').replace(/[=?\s]+$/, '');

export function arithmetic(text) {
  const folded = fold(words(strip(text).replace(/^(?:(?:please|what(?:['’]s| is)|how much is|solve|compute|calculate|evaluate|the value of|the answer to)[:\s]+)+/i, '')
    .replace(/−/g, '-')));
  if (!folded || folded.length > 1000) return undefined;
  // "15% of 240" is arithmetic, but it is percent.js's question: the reading would be
  // "15/100*240" and the answer would be right while the sentence around it was wrong.
  if (/%|\bpercent\b/i.test(folded)) return undefined;
  const result = evaluate(folded);
  if (!result) return undefined;
  // The reading is shown, not the question: "what is 17 times 23" is answered by "17*23",
  // and "the square root of 144" by "√144", so the arithmetic can be checked by eye.
  return `\`${folded}\` = **${show(result.value)}**`;
}
