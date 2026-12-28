// The percentage questions, which are arithmetic with a sentence around it: "15% of 240",
// "20% off 80", "what percent is 30 of 120", and a change from one number to another.
import { Num, commas, show } from './number.js';

// Thousands separators are stripped before parsing: "1,240" is one number, not two.
const NUMBER = '(-?\\d[\\d,]*(?:\\.\\d+)?)';

const FORMS = [
  { kind: 'of', pattern: new RegExp(`^(?:what is |how much is )?${NUMBER}\\s*(?:%|percent) of ${NUMBER}$`, 'i') },
  { kind: 'off', pattern: new RegExp(`^(?:what is |how much is )?${NUMBER}\\s*(?:%|percent) off ${NUMBER}$`, 'i') },
  { kind: 'left', pattern: new RegExp(`^(?:what is |how much is )?${NUMBER} minus ${NUMBER}\\s*(?:%|percent)$`, 'i') },
  { kind: 'is', pattern: new RegExp(`^(?:what|which) percent(?:age)? (?:is )?${NUMBER} of ${NUMBER}$`, 'i') },
  { kind: 'change', pattern: new RegExp(`^(?:the )?(?:percent(?:age)? )?(?:increase|decrease|change) from ${NUMBER} to ${NUMBER}$`, 'i') },
];

export function percent(text) {
  const q = text.trim().replace(/[?\s]+$/, '');
  for (const { kind, pattern } of FORMS) {
    const match = q.match(pattern);
    if (!match) continue;
    const first = new Num(match[1].replaceAll(',', ''));
    const second = new Num(match[2].replaceAll(',', ''));
    if (kind === 'of') {
      const value = first.div(100).times(second);
      return `${show(first)}% of ${commas(show(second))} is **${commas(show(value))}**.`;
    }
    if (kind === 'off') {
      const value = second.minus(first.div(100).times(second));
      return `${show(first)}% off ${commas(show(second))} is **${commas(show(value))}** (a saving of ${commas(show(first.div(100).times(second)))}).`;
    }
    if (kind === 'left') return `${commas(show(first))} minus ${show(second)}% is **${commas(show(first.minus(second.div(100).times(first))))}**.`;
    if (kind === 'is') {
      if (second.isZero()) return undefined;
      const value = first.div(second).times(100).toSignificantDigits(12);
      return `${commas(show(first))} is **${show(value)}%** of ${commas(show(second))}.`;
    }
    // A change *from* zero has no percentage: every increase would be infinite.
    if (first.isZero()) return `Going from zero to ${commas(show(second))} is a change of **${commas(show(second))}**; a percentage change from zero is undefined.`;
    const delta = second.minus(first);
    if (delta.isZero()) return `There is **no change**: both numbers are ${commas(show(first))}.`;
    const value = delta.abs().div(first.abs()).times(100).toSignificantDigits(12);
    return `Going from ${commas(show(first))} to ${commas(show(second))} is a **${show(value)}% ${delta.isPositive() ? 'increase' : 'decrease'}** (${commas(show(delta.abs()))}).`;
  }
  return undefined;
}
