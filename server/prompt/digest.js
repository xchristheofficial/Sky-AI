// A conversation longer than the prompt budget keeps its thread: the earliest question
// (the topic), the most recent ones, and the opening of the last answer if there is room.
// Extractive and deterministic — no model tokens, no latency.
import { line } from './text.js';

export function digest(dropped, limit) {
  const asked = dropped.filter(message => message.role === 'user').map(message => line(message, 80)).filter(Boolean);
  const answered = dropped.filter(message => message.role === 'assistant').map(message => line(message, 70)).filter(Boolean);
  if (!asked.length && !answered.length) return '';
  const questions = asked.map(text => `They asked: ${text}`);
  // The earliest question is the topic; after that, the most recent ones matter most.
  const kept = questions.length <= 5 ? questions : [questions[0], ...questions.slice(-4)];
  const joined = () => kept.join('\n');
  while (kept.length > 2 && joined().length > limit) kept.splice(1, 1);
  const answer = answered.length ? `You answered: ${answered.at(-1)}` : '';
  const withAnswer = answer && joined().length + answer.length + 1 <= limit ? `${joined()}\n${answer}` : joined();
  return withAnswer.slice(0, limit);
}
