// Unit conversion: "5 miles in km", "how many grams in a pound". Handed to `convert`,
// which knows the measures; nothing here guesses a factor.
import type { Unit } from 'convert';

export async function conversion(query: string) {
  const direct = query.match(/^(?:convert\s+)?([+-]?[\d.]+)\s*([\p{L}°²³ ]+?)\s+(?:in|to|into|as)\s+([\p{L}°²³ ]+)$/iu);
  const inverse = query.match(/^how many ([\p{L}°²³ ]+?) (?:are (?:there )?)?in (?:an? |one |([\d.]+)\s*)?([\p{L}°²³ ]+)$/iu);
  if (!direct && !inverse) return;
  const { default: convert, getMeasureKind, MeasureKind } = await import('convert');
  const value = Number(direct?.[1] ?? inverse?.[2] ?? 1);
  if (!Number.isFinite(value)) return;
  const unit = (name: string) => {
    const symbol = name.trim().replace(/^degrees?\s+/i, '').replace(/^°?\s*([cfk])$/i, (_, s) => s.toUpperCase());
    return (getMeasureKind(symbol) === undefined ? symbol.toLowerCase() : symbol) as Unit;
  };
  const from = unit(direct?.[2] ?? inverse![3]);
  const to = unit(direct?.[3] ?? inverse![1]);
  if (getMeasureKind(from) === undefined || getMeasureKind(from) !== getMeasureKind(to)) return;
  const kind = getMeasureKind(from);
  const result = convert(value, from).to(to);
  if (!Number.isFinite(result)) return;
  const nearZero = kind === MeasureKind.Temperature && Math.abs(result) < 1e-12;
  const rounded = nearZero ? 0 : Number(result.toPrecision(12));
  const relation = nearZero || Math.abs(result - rounded) <= Math.abs(result) * 1e-14 ? '=' : '≈';
  const basis = /\b(months?|years?)\b/i.test(query) ? ' (using 30-day months and 365-day years)' : '';
  return `${value} ${from} ${relation} **${rounded} ${to}**${basis}`;
}
