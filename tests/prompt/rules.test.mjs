// What counts as evidence depends on the request: web excerpts, a document, reference
// notes, or nothing at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceRules } from '../../server/prompt/rules.js';

const today = '28 December 2026';

test('web answers cite, and say what they could not verify', () => {
  const rules = evidenceRules({ web: true, today });
  assert.match(rules, /numbered web excerpts/);
  assert.match(rules, /Cite the supporting excerpt in brackets/);
  assert.match(rules, new RegExp(today));
  assert.match(rules, /Never invent URLs, numbers or citations/);
});

test('a document is evidence, and reference notes are data', () => {
  assert.match(evidenceRules({ context: 'doc' }), /document excerpts/);
  assert.match(evidenceRules({ knowledge: 'notes' }), /reference notes/);
});

test('with nothing to cite, the model is told to check itself instead', () => {
  const rules = evidenceRules({});
  assert.match(rules, /Check your assumptions/);
  assert.doesNotMatch(rules, /web excerpts|document excerpts|reference notes/);
});

test('web wins when several are true', () => {
  assert.match(evidenceRules({ web: true, context: 'doc', today }), /numbered web excerpts/);
});
