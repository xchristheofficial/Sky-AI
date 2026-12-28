// A ranking fixture: three countries, three cities, and the precomputed rows the pack holds.
export const countries = {
  kenya: { name: 'Kenya', area: 580367, continent: 'Africa' },
  uganda: { name: 'Uganda', area: 241550, continent: 'Africa' },
  russia: { name: 'Russia', area: 17098242, continent: 'Europe' },
};

export const places = {
  nairobi: [{ name: 'Nairobi', country: 'Kenya', population: 2750547 }],
  mombasa: [{ name: 'Mombasa', country: 'Kenya', population: 799668 }],
};

export const rankings = {
  'country area': { order: 'largest', kind: 'country', field: 'area', list: [{ name: 'Russia', area: 17098242 }, { name: 'Kenya', area: 580367 }] },
  'country area smallest': { order: 'smallest', kind: 'country', field: 'area', list: [{ name: 'Uganda', area: 241550 }, { name: 'Kenya', area: 580367 }] },
  'country area africa': { order: 'largest', kind: 'country', continent: 'Africa', field: 'area', list: [{ name: 'Kenya', area: 580367 }, { name: 'Uganda', area: 241550 }] },
  'country count': { kind: 'country', count: 247, continents: 7 },
  'country landlocked': { count: 45, list: [{ name: 'Uganda', area: 241550 }] },
  'country count africa': { kind: 'country', count: 60 },
  'country count narnia': {},
  'city population': { order: 'largest', kind: 'place', field: 'population', list: [{ name: 'Shanghai', population: 22315474 }] },
  'city kenya': { order: 'largest', kind: 'place', country: 'Kenya', list: [{ name: 'Nairobi', population: 2750547 }] },
};

export const lookup = (type, term) => (type === 'country' ? countries[term] : type === 'place' ? places[term] : type === 'ranking' ? rankings[term] : undefined);
