// Arithmetic the app can do exactly: linear equations, comparisons, percentages, and a
// small expression parser over decimal. A model is never asked what 15% of 240 is.
import { Decimal } from 'decimal.js';
import { conversion } from './units';

const Num = Decimal.clone({ precision: 170, toExpPos: 170, toExpNeg: -15 });

// Solve first-degree equations on both sides of '=' without evaluating user code.

export function linearEquation(text: string) {
  const q = text.replace(/^(?:for [a-z]|the equation)\s*:?\s*/i, '').replace(/\s*[,;]?\s*for [a-z]$/i, '').replace(/\s+/g, '');
  if (q.length > 300 || !/^[a-z\d.+*-]+=[a-z\d.+*-]+$/i.test(q)) return;
  const vars = new Set(q.match(/[a-z]/gi));
  if (vars.size !== 1) return;
  const variable = [...vars][0];
  if (variable.toLowerCase() === 'e') return;
  let slope = new Num(0), constant = new Num(0);
  for (const [index, side] of q.split('=').entries()) {
    const terms = side.match(/[+-]?[^+-]+/g);
    if (!terms || terms.join('') !== side) return;
    for (const term of terms) {
      const match = term.match(/^([+-]?)(\d*\.?\d+)?(\*?[a-z])?$/i);
      if (!match || !match[2] && (!match[3] || match[3].startsWith('*'))) return;
      const value = new Num(match[2] || 1).times((match[1] === '-' ? -1 : 1) * (index ? -1 : 1));
      if (match[3]) slope = slope.plus(value); else constant = constant.minus(value);
    }
  }
  if (slope.isZero()) return constant.isZero() ? `Every value of **${variable}** satisfies this equation.` : 'There is **no solution**: the variable terms cancel, but the constants differ.';
  const value = constant.div(slope).toSignificantDigits(16);
  return `**${variable} ${slope.times(value).eq(constant) ? '=' : '≈'} ${value}**\n\nCollecting like terms gives \`${slope}${variable} = ${constant}\`. Divide both sides by ${slope}.`;
}

export async function arithmetic(query: string) {
  if (query.length > 260 || !/\d|^how many/i.test(query)) return;
  const q = query.replace(/^(?:(?:please|what(?:['’]s| is)|how much is|solve|compute|calculate|evaluate|the value of|the answer to)[:\s]+)+/i, '')
    .replace(/[=?.\s]+$/, '').replace(/−/g, '-').replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  const converted = linearEquation(q) ?? await conversion(q);
  if (converted) return converted;
  const compare = q.match(/^(?:which(?: is|['’]s)? )?(larger|greater|bigger|smaller|less|higher|lower|compare)[:,]?\s+(-?\d+(?:\.\d+)?)\s*(?:,|or|and|vs\.?)\s*(-?\d+(?:\.\d+)?)$/i);
  if (compare) {
    const [, word, a, b] = compare;
    const diff = new Num(a).cmp(b);
    if (!diff) return `**${a} and ${b} are equal.**`;
    const first = (diff > 0) !== /smaller|less|lower/i.test(word);
    return `**${first ? a : b}** is ${/^compare$/i.test(word) ? 'larger' : word.toLowerCase()}. (${a} ${diff > 0 ? '>' : '<'} ${b})`;
  }
  const change = q.match(/^(?:the )?(?:percent(?:age)? )?(?:increase|decrease|change) from (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)$/i);
  if (change) {
    const delta = new Num(change[2]).minus(change[1]);
    if (delta.isZero()) return 'There is no change.';
    if (+change[1] === 0) return `The change is **${delta}**. A percentage change from zero is undefined.`;
    const percent = delta.abs().times(100).div(change[1]).toSignificantDigits(12);
    return `A change of **${delta}** (${percent}% ${delta.isPositive() ? 'increase' : 'decrease'}).`;
  }
  const percent = q.match(/^(?:what|which) percent(?:age)? (?:is (\d+(?:\.\d+)?) of (\d+(?:\.\d+)?)|of (\d+(?:\.\d+)?) is (\d+(?:\.\d+)?))$/i);
  if (percent) {
    const total = percent[2] ?? percent[3];
    if (!+total) return 'The percentage is undefined because the total is zero.';
    return `**${new Num(percent[1] ?? percent[4]).times(100).div(total).toSignificantDigits(12)}%**`;
  }
  // "half of 40" and "1 million divided by 7" are sums written in words: expanded first,
  // because the scaling word sits between the digits and the operator.
  const spoken = q
    .replace(/\b(?:(?:a|one|two|three) )?(half|third|quarter)s? of\s+(.+)$/i, (_, word: string, amount: string) => {
      const rest = amount.trim();
      const divisor = word.toLowerCase() === 'half' ? 2 : word.toLowerCase() === 'third' ? 3 : 4;
      return /^[\d.]+$/.test(rest) ? `${rest}/${divisor}` : `(${rest})/${divisor}`;
    })
    .replace(/\b(?:double|twice)\s+(.+)$/i, '2*($1)')
    .replace(/\b(?:triple|thrice)\s+(.+)$/i, '3*($1)')
    .replace(/\b(\d+(?:\.\d+)?)\s*(thousand|million|billion|trillion)\b/gi, (_, amount: string, word: string) => {
      const scale = { thousand: 1000, million: 1e6, billion: 1e9, trillion: 1e12 }[word.toLowerCase() as 'million'];
      return new Num(amount).times(scale).toString();
    });
  const clean = spoken.replace(/\bplus\b/gi, '+').replace(/\bminus\b/gi, '-').replace(/\*\*|\bto the power of\b/gi, '^')
    .replace(/multiplied by|times|×|(\d)\s*x(?=\s*\d)/gi, '$1*').replace(/divided by|÷/gi, '/')
    .replace(/(?:%|\bpercent)\s*of\b/gi, '/100*').replace(/\bsquared\b|²/gi, '^2').replace(/\bcubed\b|³/gi, '^3')
    .replace(/(?:the )?square root of|sqrt|√/gi, '√').replace(/^factorial of (\d+)$/i, '$1!').trim();
  if (clean.length > 1000 || !/^[\d.\s+*/^()!√-]+$/.test(clean) || !/[\d)]\s*[+*/^!-]|√/.test(clean)) return;
  const t = clean.match(/[\d.]+|[()+*/^!√-]/g) ?? [];
  let p = 0;
  function atom(): Decimal {
    const tok = t[p++];
    if (tok === '√') return atom().sqrt();
    if (tok === '(') { const n = sum(); return t[p++] === ')' ? n : new Num(NaN); }
    return new Num(tok && /^\d*\.?\d+$/.test(tok) ? tok : NaN);
  }
  function power(): Decimal {
    if (t[p] === '-') { p++; return power().negated(); }
    if (t[p] === '+') { p++; return power(); }
    const n = atom();
    if (t[p] === '!') {
      p++;
      if (!n.isInteger() || n.isNegative() || n.gt(100)) return new Num(NaN);
      let product = new Num(1);
      for (let i = 2; i <= n.toNumber(); i++) product = product.times(i);
      return product;
    }
    if (t[p] === '^') { p++; const exp = power(); return exp.abs().lte(10000) ? n.pow(exp) : new Num(NaN); }
    return n;
  }
  function product(): Decimal {
    let n = power();
    while (t[p] === '*' || t[p] === '/') n = t[p++] === '*' ? n.times(power()) : n.div(power());
    return n;
  }
  function sum(): Decimal {
    let n = product();
    while (t[p] === '+' || t[p] === '-') n = t[p++] === '+' ? n.plus(product()) : n.minus(product());
    return n;
  }
  const value = sum();
  if (p !== t.length) return;
  if (!value.isFinite()) return 'I couldn’t find a finite real result. Check the expression for division by zero, invalid roots or unsupported powers.';
  const rounded = value.isInteger() ? value : value.toSignificantDigits(16);
  return `\`${q}\` ${rounded.equals(value) ? '=' : '≈'} **${rounded}**`;
}

// Count characters directly: language models see subword tokens, not individual letters.
