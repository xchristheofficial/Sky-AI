// Arithmetic as parsed numbers, never as evaluated code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arithmetic, evaluate, fold } from '../../server/quick/expression.js';

test('precedence, parentheses and powers', () => {
  assert.equal(evaluate('2+3*4').value.toString(), '14');
  assert.equal(evaluate('(2+3)*4').value.toString(), '20');
  assert.equal(evaluate('2^10').value.toString(), '1024');
  assert.equal(evaluate('10/4').value.toString(), '2.5');
});

test('roots, factorials and unary minus', () => {
  assert.equal(evaluate('√144').value.toString(), '12');
  assert.equal(evaluate('5!').value.toString(), '120');
  assert.equal(evaluate('-3+10').value.toString(), '7');
});

test('the words people type become operators', () => {
  assert.equal(fold('2 plus 3 times 4'), '2 + 3 * 4');
  assert.equal(fold('the square root of 144'), '√144');
  assert.equal(fold('2 squared'), '2 ^2');
});

test('an expression is only arithmetic', () => {
  assert.equal(evaluate('process.exit(1)'), undefined);
  assert.equal(evaluate('1/0'), undefined);
  assert.equal(evaluate('2+3*'), undefined);
  assert.equal(arithmetic('what is the capital of kenya'), undefined);
});

test('a question is answered with its reading shown', () => {
  assert.equal(arithmetic('what is 17 times 23'), '`17 * 23` = **391**');
  assert.equal(arithmetic('What is 2 + 3 * 4?'), '`2 + 3 * 4` = **14**');
});

// Numbers written as words are still sums: the scaling word sits between the digits and the
// operator, so it is expanded before the expression is folded.
test('a number written as a word is a number', async () => {
  const { arithmetic } = await import('../../server/quick/expression.js');
  assert.equal(arithmetic('what is 1 million divided by 7'), '`1000000 / 7` = **142857.1428571429**');
  assert.equal(arithmetic('1.1 million plus 1'), '`1100000 + 1` = **1100001**');
  assert.equal(arithmetic('2 billion divided by 4'), '`2000000000 / 4` = **500000000**');
});

test('fractions and multiples, said in words', async () => {
  const { arithmetic } = await import('../../server/quick/expression.js');
  assert.equal(arithmetic('half of 40'), '`40/2` = **20**');
  assert.equal(arithmetic('a third of 90'), '`90/3` = **30**');
  assert.equal(arithmetic('a quarter of 80'), '`80/4` = **20**');
  assert.equal(arithmetic('double 12'), '`2*(12)` = **24**');
  assert.equal(arithmetic('twice 21'), '`2*(21)` = **42**');
  assert.equal(arithmetic('triple 7'), '`3*(7)` = **21**');
});
