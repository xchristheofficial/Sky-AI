// Formatting shared by the fact readers: numbers, lists, temperature scales, and the
// two record resolvers that tolerate "the" and "the element". Nothing here estimates; the
// readers return silence when a field is missing.

export const commas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const list = (items, type = 'conjunction') => new Intl.ListFormat('en', { type }).format(items);
export const round = (value, places) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
// The periodic table ships SI temperatures; a reader thinks in °C.
export const celsius = kelvin => Math.round(kelvin - 273.15);
export const fahrenheit = kelvin => Math.round((kelvin - 273.15) * 9 / 5 + 32);
// "Aland, Andorra, … and 25 more." reads better than two "and"s.
export const sample = (names, shown) => {
  const rest = names.length - shown;
  return list(rest > 0 ? [...names.slice(0, shown), `${rest} more`] : names.slice(0, shown));
};

export const plain = text => /^[a-z0-9 .'-]+$/.test(text);

export function country(name, lookup) {
  const clean = name.trim();
  const record = lookup('country', clean) ?? (clean.startsWith('the ') ? undefined : lookup('country', `the ${clean}`));
  return record?.capital ? record : undefined;
}

export function element(name, lookup) {
  const clean = name.trim().replace(/^(?:the element |element )/, '');
  const record = lookup('element', clean);
  return record?.number ? record : undefined;
}
