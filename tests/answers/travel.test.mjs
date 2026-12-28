// Airports, US states, time zones and currency symbols: the four kinds added with the second
// pack expansion. Each reader takes its lookup, so the shapes can be checked against a handful
// of rows instead of the ten-megabyte pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airports } from '../../server/answers/airports.js';
import { states } from '../../server/answers/states.js';
import { offset, symbols, zones } from '../../server/answers/zones.js';

const MBA = { name: 'Mombasa Moi International Airport', city: 'Mombasa', country: 'Kenya', iata: 'MBA', icao: 'HKMO' };
const LHR = { name: 'London Heathrow Airport', city: 'London', country: 'United Kingdom', iata: 'LHR', icao: 'EGLL' };
const LOZ = { name: 'London-Corbin Airport/Magee Field', city: 'London', country: 'United States', iata: 'LOZ', icao: 'KLOZ' };
const LGW = { name: 'London Gatwick Airport', city: 'London', country: 'United Kingdom', iata: 'LGW', icao: 'EGKK' };

const AIRPORT_ROWS = {
  mba: MBA, 'mombasa moi international': MBA, heathrow: LHR, lhr: LHR,
  'city london': { city: 'london', airports: [
    { name: LGW.name, iata: 'LGW', country: 'United Kingdom' },
    { name: LHR.name, iata: 'LHR', country: 'United Kingdom' },
    { name: LOZ.name, iata: 'LOZ', country: 'United States' },
  ] },
  'city mombasa': { city: 'mombasa', airports: [{ name: MBA.name, iata: 'MBA', country: 'Kenya' }] },
  'country kenya': { country: 'Kenya', count: 23, airports: [{ name: MBA.name, iata: 'MBA', city: 'Mombasa' }] },
};
const airportLookup = (kind, term) => (kind === 'airport' ? AIRPORT_ROWS[term] : undefined);

test('a code, a name and a city all reach the same airport', () => {
  assert.equal(airports('which airport is mba', airportLookup).answer, '**MBA** is Mombasa Moi International Airport, serving Mombasa, Kenya.');
  assert.match(airports('what airport is heathrow', airportLookup).answer, /\*\*LHR\*\* is London Heathrow Airport/);
  assert.match(airports('what is the airport code for mombasa', airportLookup).answer, /\*\*MBA\*\*/);
});

test('a city with airports in two countries says so', () => {
  const answer = airports('what is the airport code for london', airportLookup).answer;
  assert.match(answer, /across 2 countries/);
  assert.match(answer, /in the United Kingdom/);
  assert.match(answer, /in the United States/);
});

test('a country counts only airports with a code, and says so', () => {
  assert.match(airports('how many airports in kenya', airportLookup).answer, /The pack lists \*\*23 airports\*\* with an IATA code/);
  assert.equal(airports('how many airports in narnia', airportLookup), undefined);
});

test('state capitals, codes and the reverse question', () => {
  const rows = {
    ohio: { name: 'Ohio', capital: 'Columbus', abbr: 'OH', country: 'the United States' },
    tx: { name: 'Texas', capital: 'Austin', abbr: 'TX', country: 'the United States' },
    texas: { name: 'Texas', capital: 'Austin', abbr: 'TX', country: 'the United States' },
    'capital albany': { name: 'New York', capital: 'Albany', abbr: 'NY', country: 'the United States' },
  };
  const lookup = (kind, term) => (kind === 'state' ? rows[term] : undefined);
  assert.equal(states('what is the capital of ohio', lookup).answer, 'The capital of **Ohio** is **Columbus**.');
  assert.equal(states('what is the abbreviation for texas', lookup).answer, 'The abbreviation for **Texas** is **TX**, and its capital is Austin.');
  assert.equal(states('what does tx stand for', lookup).answer, '**TX** is Texas, whose capital is Austin.');
  assert.equal(states('which state is albany the capital of', lookup).answer, 'Albany is the capital of **New York**, in the United States.');
  assert.equal(states('what is the capital of kenya', lookup), undefined, 'a country is not a state');
});

test('zones count, list, and never claim a current time', () => {
  const rows = {
    russia: { country: 'Russia', code: 'RU', zones: ['Asia/Anadyr', 'Europe/Moscow'] },
    'united states of america': { country: 'United States of America', code: 'US', zones: ['America/Adak', 'America/New_York'] },
    'africa/nairobi': { zone: 'Africa/Nairobi', countries: ['KE'], utc: 180 },
  };
  const lookup = (kind, term) => (kind === 'timezone' ? rows[term] : undefined);
  assert.equal(zones('how many time zones does russia have', lookup).answer, 'Russia keeps **2 time zones**: Asia/Anadyr, Europe/Moscow.');
  assert.match(zones('what time zones does the united states of america have', lookup).answer, /keeps \*\*2 time zones\*\*: \*\*America\/Adak\*\*, \*\*America\/New_York\*\*/);
  assert.equal(zones('what time zone is narnia in', lookup), undefined);
});

test('an offset is a property of the zone, formatted to the minute', () => {
  assert.equal(offset(180), 'UTC+03:00');
  assert.equal(offset(-90), 'UTC−01:30');
  assert.equal(offset(0), 'UTC+00:00');
});

test('currency symbols, by name and by code', () => {
  // The pack keys a currency by its code and by its name: people say "the euro", not "EUR".
  const rows = {
    eur: { code: 'EUR', currency: 'Euro', symbol: '€', countries: ['Austria', 'Belgium'] },
    euro: { code: 'EUR', currency: 'Euro', symbol: '€', countries: ['Austria', 'Belgium'] },
    kes: { code: 'KES', currency: 'Kenyan Shilling', symbol: 'KSh', countries: ['Kenya'] },
    'kenyan shilling': { code: 'KES', currency: 'Kenyan Shilling', symbol: 'KSh', countries: ['Kenya'] },
  };
  const lookup = (kind, term) => (kind === 'currency' ? rows[term] : undefined);
  assert.equal(symbols('what is the symbol for the euro', lookup).answer, 'The symbol for the **Euro** (EUR) is **€**. It is used in 2 countries.');
  assert.equal(symbols('what is the currency symbol for the kenyan shilling', lookup).answer, 'The symbol for the **Kenyan Shilling** (KES) is **KSh**. It is used in Kenya.');
  assert.equal(symbols('what is the symbol for the narnian crown', lookup), undefined);
});
