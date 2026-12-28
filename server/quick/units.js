// Unit conversion, handed to `convert` rather than to a table of factors kept here: the same
// library the browser uses, so the two candidates for an answer never disagree by a factor.
import convert, { MeasureKind, getMeasureKind } from 'convert';

const DIRECT = /^(?:convert\s+)?([+-]?[\d.]+)\s*([\p{L}°²³ ]+?)\s+(?:in|to|into|as)\s+([\p{L}°²³ ]+)$/iu;
const INVERSE = /^how many ([\p{L}°²³ ]+?) (?:are (?:there )?)?in (?:an? |one |([\d.]+)\s*)?([\p{L}°²³ ]+)$/iu;

// "How many ounces in a cup?" is a question about **fluid** ounces: a dry ounce has no defined
// volume, so the fluid reading is the only one with an answer. The other side decides — a mass
// ounce against a volume unit is a fluid ounce, and against a mass unit it stays a mass ounce.
const OUNCE = /^(?:ounces?|oz)$/i;
const fluid = (first, second) => OUNCE.test(first) && getMeasureKind(second) === MeasureKind.Volume ? 'fl oz' : '';

/** Spelled-out fluid measures, which the library only knows in their abbreviated form. */
const FLUID = /^(?:fluid\s+ounces?|fl\.?\s*oz\.?)$/i;

/** "km" stays "km"; "degrees c" becomes "C". A name the library does not know is lowered. */
const unit = name => {
  if (FLUID.test(name.trim())) return 'fl oz';
  const symbol = name.trim().replace(/^degrees?\s+/i, '').replace(/^°?\s*([cfk])$/i, (_, letter) => letter.toUpperCase());
  return getMeasureKind(symbol) === undefined ? symbol.toLowerCase() : symbol;
};

export function conversion(text) {
  const q = text.trim().replace(/[?\s]+$/, '');
  const direct = q.match(DIRECT);
  const inverse = q.match(INVERSE);
  if (!direct && !inverse) return undefined;
  const value = Number(direct?.[1] ?? inverse?.[2] ?? 1);
  if (!Number.isFinite(value)) return undefined;
  const saidFrom = (direct?.[2] ?? inverse[3]).trim();
  const saidTo = (direct?.[3] ?? inverse[1]).trim();
  const from = fluid(saidFrom, unit(saidTo)) || unit(saidFrom);
  const to = fluid(saidTo, from) || unit(saidTo);
  if (getMeasureKind(from) === undefined || getMeasureKind(from) !== getMeasureKind(to)) return undefined;
  const kind = getMeasureKind(from);
  const result = convert(value, from).to(to);
  if (!Number.isFinite(result)) return undefined;
  const nearZero = kind === MeasureKind.Temperature && Math.abs(result) < 1e-12;
  const rounded = nearZero ? 0 : Number(result.toPrecision(12));
  const exact = nearZero || Math.abs(result - rounded) <= Math.abs(result) * 1e-14;
  // An inexact conversion is shown to six significant digits: "about 26.4555 lb" is easier
  // to read than twelve digits that pretend to a precision the source does not have.
  const relation = exact ? 'is' : 'is about';
  const shown = exact ? String(rounded) : String(Number(result.toPrecision(6)));
  const basis = /\b(months?|years?)\b/i.test(q) ? ' (using 30-day months and 365-day years)' : '';
  return `${value} ${from} ${relation} **${shown} ${to}**${basis}.`;
}
