// Shared formatting for the country-profile readers: how a country is named at the start of
// a sentence, how a list reads, and how a number is written.
export const title = country => country.name.replace(/^the /, 'The ');

/** "A, B, C and D" — the way a person lists neighbours. */
export const join = (items, type = 'conjunction') => new Intl.ListFormat('en', { type }).format(items);

export const commas = value => new Intl.NumberFormat('en').format(value);

/** 1.28 → "1.28° N"; -1.28 → "1.28° S". */
export const degrees = (value, positive, negative) => `${Math.abs(Math.round(value * 100) / 100)}° ${value < 0 ? negative : positive}`;

export const SOURCE = { label: 'World Countries', link: 'https://github.com/mledoze/countries' };
