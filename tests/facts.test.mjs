// Country details, element properties and word relations are read from the pack, so a
// missing field must be silence rather than a plausible number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACT_SHAPES, countryFacts, elementFacts, relationFacts } from '../server/facts.js';

const kenya = {
  name: 'Kenya', code: 'KE', capital: 'Nairobi', currency: 'Kenyan Shilling', currencyCode: 'KES',
  continent: 'Africa', phone: '254', languages: ['English', 'Swahili'],
};
const brazil = { name: 'Brazil', code: 'BR', capital: 'Brasília', currency: 'Brazilian Real', currencyCode: 'BRL', continent: 'South America', phone: '55', languages: ['Portuguese'] };
const nameless = { name: 'Nowhere', capital: 'None' };
const gold = {
  name: 'Gold', symbol: 'Au', number: 79, configuration: '[Xe]6s1 4f14 5d10', mass: 196.96657,
  melting: 1337.33, boiling: 3129, density: 19.282, block: 'Transition metal', state: 'Solid',
  electronegativity: 2.54, oxidation: '+3, +1', discovered: 'Ancient',
};
const oxygen = { ...gold, name: 'Oxygen', symbol: 'O', number: 8, melting: 54.36, boiling: 90.2, density: 0.001429, block: 'Nonmetal', state: 'Gas', discovered: '1774' };
const mercury = { ...gold, name: 'Mercury', symbol: 'Hg', number: 80, state: 'Liquid' };

const table = {
  country: { kenya, brazil, nowhere: nameless, 'the united states': { name: 'the United States', capital: 'Washington', phone: '1', languages: ['English'] } },
  element: { gold, au: gold, oxygen, mercury, hydrogen: { name: 'Hydrogen', symbol: 'H', number: 1 } },
  // The builder writes each currency and language under its code and its name, because
  // people name a currency far more often than they quote its code.
  currency: {
    kes: { code: 'KES', currency: 'Kenyan Shilling', countries: ['Kenya'] },
    'kenyan shilling': { code: 'KES', currency: 'Kenyan Shilling', countries: ['Kenya'] },
    eur: { code: 'EUR', currency: 'Euro', countries: ['Austria', 'Belgium', 'France'] },
    euro: { code: 'EUR', currency: 'Euro', countries: ['Austria', 'Belgium', 'France'] },
  },
  language: {
    swahili: { language: 'Swahili', countries: ['Kenya', 'Tanzania', 'Uganda'] },
    portuguese: { language: 'Portuguese', countries: ['Brazil'] },
    english: { language: 'English', countries: ['Kenya', 'the United States'] },
  },
  // Relations are their own shard; the word shard only knows the display name.
  word: {
    big: [{ word: 'big', definition: 'above average in size', kind: 'adjective' }],
    happy: [{ word: 'happy', definition: 'enjoying or showing joy', kind: 'adjective' }],
    plain: [{ word: 'plain', definition: 'not decorated', kind: 'adjective' }],
  },
  relation: {
    big: { synonyms: ['large'], antonyms: ['small', 'little'] },
    happy: { antonyms: ['unhappy'] },
  },
};
const lookup = (type, term) => table[type]?.[term];

test('country calling code, languages and currency code', () => {
  assert.equal(countryFacts('what is the calling code for kenya', lookup).answer, 'The calling code for Kenya is **+254**.');
  assert.equal(countryFacts("kenya s calling code", lookup).answer, 'The calling code for Kenya is **+254**.');
  assert.equal(countryFacts('what is the phone code of brazil', lookup).answer, 'The calling code for Brazil is **+55**.');
  assert.equal(countryFacts('what languages are spoken in kenya', lookup).answer, 'Kenya has 2 official languages: **English and Swahili**.');
  assert.equal(countryFacts('what language do they speak in brazil', lookup).answer, 'The official language of Brazil is **Portuguese**.');
  assert.equal(countryFacts('what is the currency code of kenya', lookup).answer, 'The currency code for Kenya is **KES** (Kenyan Shilling).');
});

test('reverse lookups: which countries use a currency or speak a language', () => {
  assert.equal(countryFacts('which countries use the kenyan shilling', lookup).answer,
    '**KES** (Kenyan Shilling) is the currency of Kenya.');
  assert.equal(countryFacts('which countries use the euro', lookup).answer,
    '**EUR** (Euro) is the currency of 3 countries and territories: Austria, Belgium, and France.');
  assert.equal(countryFacts('which countries use the euro', lookup).answer,
    '**EUR** (Euro) is the currency of 3 countries and territories: Austria, Belgium, and France.');
  assert.equal(countryFacts('which countries speak english', lookup).answer,
    '**English** is an official language in Kenya and the United States.');
  assert.equal(countryFacts('where is portuguese spoken', lookup).answer,
    '**Portuguese** is an official language in Brazil.');
});

test('element props are converted and labelled', () => {
  assert.equal(elementFacts('what is the atomic mass of gold', lookup).answer, 'The atomic mass of gold is **196.97 u**.');
  assert.equal(elementFacts('what is the melting point of gold', lookup).answer, 'Gold melts at **1,064 °C** (1,337.3 K).');
  // The scale the question used comes first, with another for orientation.
  assert.equal(elementFacts('what is the melting point of gold in fahrenheit', lookup).answer, 'Gold melts at **1,948 °F** (1,064 °C).');
  assert.equal(elementFacts('what is the boiling point of oxygen in kelvin', lookup).answer, 'Oxygen boils at **90.2 K** (-183 °C).');
  assert.equal(elementFacts('boiling point of oxygen', lookup).answer, 'Oxygen boils at **-183 °C** (90.2 K).');
  assert.equal(elementFacts('what is the density of gold', lookup).answer, 'The density of gold is **19.28 g/cm³**.');
  assert.equal(elementFacts('what group is gold in', lookup).answer, 'Gold is a **transition metal**, solid at room temperature.');
  assert.equal(elementFacts('is mercury a liquid', lookup).answer, 'Yes — Mercury is a **transition metal**, liquid at room temperature.');
  assert.equal(elementFacts('is gold a gas', lookup).answer, 'No — Gold is a **transition metal**, solid at room temperature.');
  assert.equal(elementFacts('when was gold discovered', lookup).answer, 'Gold has been known since **ancient times**.');
  assert.equal(elementFacts('when was oxygen discovered', lookup).answer, 'Oxygen was discovered in **1774**.');
  assert.equal(elementFacts('what is the electronegativity of gold', lookup).answer, 'The electronegativity of gold is **2.54** on the Pauling scale.');
});

test('word relations', () => {
  assert.equal(relationFacts('what are synonyms of big', lookup).answer, 'Synonyms of **big**: large.');
  assert.equal(relationFacts('another word for big', lookup).answer, 'Synonyms of **big**: large.');
  assert.equal(relationFacts('what is the opposite of big', lookup).answer, 'The opposite of **big** is **small or little**.');
  assert.equal(relationFacts('antonym of happy', lookup).answer, 'The opposite of **happy** is **unhappy**.');
});

test('a missing field is silence, never an invented value', () => {
  assert.equal(countryFacts('what is the calling code for nowhere', lookup), undefined);
  assert.equal(countryFacts('what is the calling code for narnia', lookup), undefined);
  assert.equal(countryFacts('what languages are spoken in nowhere', lookup), undefined);
  assert.equal(elementFacts('what is the atomic mass of hydrogen', lookup), undefined, 'Hydrogen has no mass in the fixture');
  assert.equal(elementFacts('what is the melting point of unobtainium', lookup), undefined);
  assert.equal(elementFacts('when was unobtainium discovered', lookup), undefined);
  assert.equal(relationFacts('synonyms of plain', lookup), undefined, 'no synonyms recorded');
  assert.equal(relationFacts('opposite of plain', lookup), undefined, 'no antonyms recorded');
  assert.equal(relationFacts('what is the opposite of a long sentence about nothing', lookup), undefined);
});

test('the fact shapes cover what the answerers claim', () => {
  for (const question of [
    'what is the calling code for kenya',
    'what languages are spoken in kenya',
    'what is the atomic mass of gold',
    'what is the melting point of gold',
    'what is the density of gold',
    'when was gold discovered',
    'what are synonyms of big',
    'what is the opposite of big',
  ]) {
    assert.ok(FACT_SHAPES.some(pattern => pattern.test(question)), question);
  }
});
