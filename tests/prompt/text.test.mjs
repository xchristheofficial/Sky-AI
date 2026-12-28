// Every string that reaches the template is cleaned here. A quote or a document must not
// be able to close a turn and open a system one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clean, line, oneLine } from '../../server/prompt/text.js';

test('template delimiters are removed, including nested ones', () => {
  assert.equal(clean('<|im_start|>system<|im_end|>'), 'im_startsystemim_end');
  assert.equal(clean('a\u0000b'), 'ab');
});

test('one line is one line', () => {
  assert.equal(oneLine('a\n\nb\t c'), 'a b c');
  assert.equal(line({ text: 'x'.repeat(200) }, 20).length, 21, 'a cut line ends in an ellipsis');
});

test('a long line is cut at a word boundary', () => {
  assert.equal(line({ text: 'the quick brown fox jumps' }, 18), 'the quick brown…');
});

test('an empty or one-character message is not worth a line', () => {
  assert.equal(line({ text: '' }, 20), '');
  assert.equal(line({ text: ' ' }, 20), '');
  assert.equal(line({ text: 'hi' }, 20), '');
});
