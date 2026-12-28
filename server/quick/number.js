// One Decimal configuration for the whole quick layer, and the three ways a number is
// written for a person: exactly when it is exact, at sixteen digits when it is not, and
// with thousands separators when it is big enough to need them.
import { Decimal } from 'decimal.js';

/** High precision, no exponent until the number is very large or very small. */
export const Num = Decimal.clone({ precision: 170, toExpPos: 170, toExpNeg: -15 });

/** The number as a person would write it: exact if it is, sixteen digits if it is not. */
export const show = value => (value.isInteger() ? value.toString() : value.toSignificantDigits(16).toString());

export const commas = text => {
  const [whole, fraction] = String(text).split('.');
  return whole.replace(/\B(?=(?:\d{3})+(?!\d))/g, ',') + (fraction ? `.${fraction}` : '');
};

/** Parse a number the way a person typed it: separators and a leading sign are fine. */
export function parse(text) {
  const clean = String(text).replace(/[,'_ ]/g, '').replace(/^−/, '-');
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(clean) ? new Num(clean) : undefined;
}
