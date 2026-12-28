// Symbol, atomic number, proton and electron counts, electron configuration.
import { lookup as packLookup } from '../pack/index.js';

export function chemistry(q, lookup = packLookup) {
  const match = q.match(/^(?:what is (?:the )?)?(?:chemical symbol|symbol|atomic number|number of protons|electron(?:ic)? configuration) (?:of|for|in) (.+)$/)
    || q.match(/^how many (?:protons|electrons) (?:does (?:a |an )?(?:neutral )?(.+?) (?:atom )?have|are (?:there )?in (?:a |an )?(?:neutral )?(.+?)(?: atom)?)$/)
    || q.match(/^(?:(?:which|what) (?:chemical )?element (?:has|is|uses)|element) (?:the )?(?:(?:atomic )?number |(?:chemical )?symbol )?([a-z]{1,2}|\d{1,3})(?: protons)?$/);
  if (!match) return undefined;
  const element = lookup('element', (match[1] ?? match[2]).replace(/^(?:atom of |the element )/, ''));
  if (!element) return undefined;
  const { name, symbol, number, configuration } = element;
  let answer = `**${name}** (${symbol}) has atomic number **${number}**. Each atom has ${number} proton${number === 1 ? '' : 's'}.`;
  if (q.includes('symbol')) answer = `The chemical symbol for ${name.toLowerCase()} is **${symbol}**.`;
  if (q.includes('electrons')) answer = `A neutral atom of ${name.toLowerCase()} has **${number} electron${number === 1 ? '' : 's'}**, matching its ${number} proton${number === 1 ? '' : 's'}.`;
  if (q.includes('configuration')) answer = `The electron configuration of ${name.toLowerCase()} (${symbol}) is **${configuration}**.`;
  return { answer, label: `PubChem · ${name}`, link: `https://pubchem.ncbi.nlm.nih.gov/element/${name}` };
}
