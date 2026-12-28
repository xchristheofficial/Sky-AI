// Calendar arithmetic is answered exactly: no model, no locale guessing. Every date is
// handled at UTC midnight so a daylight-saving change cannot shift a day.
import { describe, expect, it } from 'vitest';
import { dateMath } from '../../src/lib/dates';

const now = new Date('2026-12-28T09:30:00Z');
const at = (text: string) => dateMath(text, now);

describe('days until a date', () => {
  it('accepts ISO and written-out dates', () => {
    const expected = '**63 days** until Monday, 1 March 2027 (from today, Monday, 28 December 2026).';
    expect(at('how many days until 2027-03-01')).toBe(expected);
    expect(at('days until 1 March 2027')).toBe(expected);
    expect(at('how many days until March 1, 2027')).toBe(expected);
    expect(at('Days until 2027-03-01?')).toBe(expected);
  });

  it('reports a past date as an interval ago', () => {
    expect(at('how many days until 2026-12-01')).toBe('Tuesday, 1 December 2026 was **27 days** ago (today is Monday, 28 December 2026).');
    expect(at('how many days since 2026-12-01')).toBe('**27 days** since Tuesday, 1 December 2026.');
  });

  it('handles today and the same-day case', () => {
    expect(at('how many days until 2026-12-28')).toBe('That is **today**, Monday, 28 December 2026.');
    expect(at('how many days between 2027-01-01 and 2027-01-01')).toBe('**Friday, 1 January 2027** and **Friday, 1 January 2027** are the same day.');
  });
});

describe('a span between two dates', () => {
  it('counts the difference, either way round', () => {
    expect(at('how many days between 2027-01-01 and 2027-03-01'))
      .toBe('Friday, 1 January 2027 to Monday, 1 March 2027 is **59 days** (counting the difference, not both end dates).');
    expect(at('days from 2027-03-01 to 2027-01-01'))
      .toBe('Friday, 1 January 2027 to Monday, 1 March 2027 is **59 days** (counting the difference, not both end dates).');
  });

  it('counts a leap day only when it exists', () => {
    expect(at('how many days between 2028-02-28 and 2028-03-01')).toContain('**2 days**');
    expect(at('how many days between 2027-02-28 and 2027-03-01')).toContain('**1 day**');
  });
});

describe('shifting from a date', () => {
  it('adds and subtracts whole days', () => {
    expect(at('what date is 45 days from now')).toBe('45 days from Monday, 28 December 2026 is **Thursday, 11 February 2027**.');
    expect(at('30 days before today')).toBe('30 days before Monday, 28 December 2026 is **Saturday, 28 November 2026**.');
  });

  it('names the date that was N days ago', () => {
    expect(at('30 days ago')).toBe('30 days ago was **Saturday, 28 November 2026** (today is Monday, 28 December 2026).');
  });
});

describe('refusals', () => {
  it('rejects impossible and ambiguous dates instead of rolling them over', () => {
    expect(at('how many days until 2027-02-30')).toBeUndefined();
    expect(at('how many days until 2027-13-01')).toBeUndefined();
    expect(at('how many days until 32 March 2027')).toBeUndefined();
    expect(at('how many days until 03/04/2027')).toBeUndefined();
  });

  it('leaves non-date questions alone', () => {
    for (const text of ['how many days in a year', 'how many days until I finish', 'what is the capital of Kenya', 'how many days until tomorrow']) {
      expect(at(text), text).toBeUndefined();
    }
  });
});
