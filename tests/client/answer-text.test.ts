import { describe, expect, it } from 'vitest';
import { answerHead, cutRepetition, trimSignOff } from '../../src/lib/answer-text';

describe('answerHead', () => {
  it('drops a stock opener and capitalises what follows', () => {
    expect(answerHead('Certainly! Here is how')).toBe('Here is how');
    expect(answerHead('Sure, you can swap the two')).toBe('You can swap the two');
    expect(answerHead('Great question — the answer is 4')).toBe('The answer is 4');
  });

  it('holds a partial word instead of flashing it, then releases a real one', () => {
    expect(answerHead('Sur')).toBe('');
    expect(answerHead('Sure')).toBe('');
    expect(answerHead('Surprising fact: rivers flow south')).toBe('Surprising fact: rivers flow south');
    expect(answerHead('Sur', true)).toBe('Sur');
  });

  it('leaves a designed answer alone', () => {
    // The pack answers "is mercury a liquid" exactly this way; the em dash is not an opener.
    const answer = 'Yes — Mercury is a **transition metal**, liquid at room temperature.';
    expect(answerHead(answer)).toBe(answer);
    expect(answerHead('Nairobi is the capital of Kenya.')).toBe('Nairobi is the capital of Kenya.');
    expect(answerHead('```python\nprint(1)\n```')).toBe('```python\nprint(1)\n```');
  });

  it('trims the blank lines a model opens with', () => {
    expect(answerHead('\n\n  Nairobi is the capital.')).toBe('Nairobi is the capital.');
  });
});

describe('trimSignOff', () => {
  it('removes a closing offer of further help', () => {
    expect(trimSignOff('Paris is the capital.\n\nI hope this helps!')).toBe('Paris is the capital.');
    expect(trimSignOff('Paris is the capital.\n\nLet me know if you need more detail.')).toBe('Paris is the capital.');
    expect(trimSignOff('One\n\nTwo\n\nWould you like me to go on?')).toBe('One\n\nTwo');
  });

  it('keeps content that merely mentions the phrase', () => {
    const answer = 'Let me know if is a common English phrase with an implied object.';
    expect(trimSignOff(answer)).toBe(answer);
    expect(trimSignOff('Done.')).toBe('Done.');
  });
});

describe('cutRepetition', () => {
  it('stops a looping answer at its first copy', () => {
    const line = 'The mitochondria is the powerhouse of the cell, and it makes ATP for the cell to use. ';
    const looped = line + line + line + line;
    expect(cutRepetition(looped)).toBe(line.trimEnd());
  });

  it('leaves short answers and a repeated chorus line alone', () => {
    const short = 'Na na na na, na na na na, hey hey hey, goodbye!';
    expect(cutRepetition(short)).toBe(short);
    const chorus = 'Verse one describes a river running to the sea. '
      + 'Oh oh oh, la la la. '
      + 'Verse two describes the mountains and the rain that falls on them each night. '
      + 'Oh oh oh, la la la.';
    expect(cutRepetition(chorus)).toBe(chorus);
  });
});
