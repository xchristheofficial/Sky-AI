// The questions with an exact answer, answered without the model: arithmetic, percentages,
// unit conversion and calendar arithmetic. Every one of them is deterministic, so they are
// cheaper and more reliable than a token of inference — and they run before the reference
// pack, because they cannot be wrong in the way a lookup can.
import { arithmetic } from './expression.js';
import { percent } from './percent.js';
import { conversion } from './units.js';
import { dateAnswer } from '../dates/answers.js';

export { arithmetic } from './expression.js';
export { percent } from './percent.js';
export { conversion } from './units.js';
export { dateAnswer } from '../dates/answers.js';

/**
 * @param {string} text   the user's message
 * @param {{ now?: Date, zone?: string }} context
 * @returns {{ answer: string, label?: string, link?: string }|undefined}
 */
export function quickAnswer(text, { now = new Date(), zone = '' } = {}) {
  const said = String(text ?? '');
  if (!said.trim() || said.length > 300) return undefined;
  const dated = dateAnswer(said, { now, zone });
  if (dated) return dated;
  const percentages = percent(said);
  if (percentages) return { answer: percentages, label: 'Arithmetic' };
  // "what is 5 miles in km" is a conversion with a question around it.
  const units = conversion(said) ?? conversion(said.replace(/^(?:(?:please|what(?:['’]s| is)|how much is|convert)[:\s]+)+/i, ''));
  if (units) return { answer: units, label: 'Units' };
  const sum = arithmetic(said);
  if (sum) return { answer: sum, label: 'Arithmetic' };
  return undefined;
}
