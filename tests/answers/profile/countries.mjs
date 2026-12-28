// The fixture every profile test shares: two countries that differ in every way that
// matters — one with neighbours, one island, one with a translated name.
export const kenya = {
  name: 'Kenya', code: 'KE', capital: 'Nairobi', currency: 'Kenyan Shilling', currencyCode: 'KES',
  continent: 'Africa', official: 'Republic of Kenya', iso3: 'KEN', area: 580367, subregion: 'Eastern Africa',
  borders: ['Ethiopia', 'Somalia', 'South Sudan', 'Tanzania', 'Uganda'], landlocked: false, demonym: 'Kenyan',
  tld: '.ke', independent: true, unMember: true, at: [1, 38],
  names: { French: 'Kenya', German: 'Kenia', Japanese: 'ケニア' },
};

export const japan = {
  name: 'Japan', code: 'JP', capital: 'Tokyo', currency: 'Japanese Yen', currencyCode: 'JPY',
  continent: 'Asia', official: 'Japan', area: 377930, subregion: 'Eastern Asia', borders: [],
  landlocked: false, demonym: 'Japanese', tld: '.jp', unMember: true, at: [36, 138],
  names: { French: 'Japon', German: 'Japan' },
};

/** Two more, so "does Kenya border Tanzania" has something to look up. */
export const tanzania = { name: 'Tanzania', borders: ['Kenya', 'Uganda'], landlocked: false, area: 947303 };
export const china = { name: 'China', borders: ['India'], landlocked: false, area: 9596961 };

/** A country the pack does not hold at all, for the silence tests. */
export const lookup = (type, term) => {
  if (type !== 'country') return undefined;
  return { kenya, japan, tanzania, china }[term];
};
