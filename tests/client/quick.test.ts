// The exact answers the client gives before a request is made. These ran inside
// assistant.ts with no tests until they moved into lib/quick/.
import { describe, expect, it } from 'vitest';
import { arithmetic } from '../../src/lib/quick/math';
import { conversion } from '../../src/lib/quick/units';
import { countLetters } from '../../src/lib/quick/letters';
import { highlights } from '../../src/lib/quick/highlights';

describe('letters', () => {
  it('counts letters in a word, and one letter in particular', () => {
    expect(countLetters('how many letters in strawberry')).toMatch(/10/);
    expect(countLetters('how many r in strawberry')).toMatch(/\*\*3\*\*/);
  });
});

describe('arithmetic', () => {
  it('does the sums people ask for', async () => {
    // The working is shown beside the result, so a reader can check it.
    expect(await arithmetic('15% of 240')).toBe('`15% of 240` = **36**');
    expect(await arithmetic('what is 2 + 2 * 3')).toMatch(/8/);
    expect(await arithmetic('the square root of 144')).toMatch(/12/);
    expect(await arithmetic('what percent is 30 of 240')).toMatch(/12\.5%/);
    // The same spoken forms the server answers, so the two agree before a request is made.
    expect(await arithmetic('half of 40')).toBe('`half of 40` = **20**');
    expect(await arithmetic('twice 21')).toBe('`twice 21` = **42**');
    expect(await arithmetic('what is 1 million divided by 7')).toMatch(/142857/);
  });

  it('solves a one-variable equation and explains it', async () => {
    const answer = await arithmetic('solve 3x + 5 = 20');
    expect(answer).toMatch(/\*\*x = 5\*\*/);
    expect(answer).toMatch(/Divide both sides/);
  });

  it('declines what it cannot parse', async () => {
    expect(await arithmetic('what is love')).toBeUndefined();
    expect(await arithmetic('2 + ' + 'x'.repeat(400))).toBeUndefined();
  });
});

describe('units', () => {
  it('converts in the direction asked, with a rounded result', async () => {
    expect(await conversion('5 miles in km')).toMatch(/\*\*8\.04672 km\*\*/);
    expect(await conversion('100 c to f')).toMatch(/212/);
  });

  it('refuses a conversion between measures that do not match', async () => {
    expect(await conversion('5 kg in kilometers')).toBeUndefined();
    expect(await conversion('convert hello to kilometres')).toBeUndefined();
  });
});

describe('highlights', () => {
  const document = 'The report opens with the budget shortfall for the coming year. '
    + 'Spending on staffing rose by twelve percent across the department. '
    + 'The budget shortfall was traced to delayed procurement in the last quarter. '
    + 'A separate section covers travel and its own budget line. '
    + 'Staffing levels are projected to stay flat next year. '
    + 'The closing pages list the budget approvals still outstanding.';

  it('ranks the sentences that carry the document, and keeps their order', () => {
    const summary = highlights(document, 2) ?? '';
    expect(summary.startsWith('**Key points**')).toBe(true);
    expect(summary).toContain('budget shortfall');
    // The closing sentence is the least representative of the six.
    expect(summary).not.toContain('closing pages');
  });

  it('declines a document too short to choose from', () => {
    expect(highlights('', 3)).toBeUndefined();
    expect(highlights('One short sentence about nothing much at all.', 3)).toBeUndefined();
  });
});
