// The capability scoreboard: real questions, the answer Sky must produce from the
// reference pack alone, and the questions where it must stay silent and let the model
// answer.
//
// One case per file under scripts/eval/cases/, named so the directory reads as a list of
// questions and adding a case is a new file rather than an edit to a shared array. Each
// file exports:
//
//   q        the question, exactly as a person would type it
//   answer   the exact string the reader sees
//   matches  a pattern the answer must satisfy (used where a clock is involved)
//   context  no direct answer, but these notes must reach the model
//   silent   no reference answer at all — the model handles it without misleading notes
//
// scripts/eval/families.json records which section of the scoreboard each case belongs
// to, so the printed report still reads as sections.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const directory = new URL('./eval/cases/', import.meta.url);

/** A case is data, not code: it is read from its file without being executed. */
function parseCase(source, file) {
  const value = {};
  const body = source.slice(source.indexOf('{') + 1, source.lastIndexOf('}'));
  for (const [, key, raw] of body.matchAll(/(\w+):\s*(.+?),\s*$/gm)) {
    const text = raw.trim();
    if (key === 'silent') value.silent = text === 'true';
    else if (text.startsWith('/')) {
      // patterns and expected notes are regex literals, so they read as they did inline
      const match = text.match(/^\/(.*)\/([a-z]*)$/s);
      if (!match) throw new Error(`${file}: ${key} has to be a regex literal`);
      value[key] = new RegExp(match[1], match[2]);
    } else value[key] = JSON.parse(text);
  }
  if (!value.q) throw new Error(`${file}: every case needs a q`);
  return value;
}

/** Every case, in the order their file names sort — which is the order they were written. */
export const cases = readdirSync(directory)
  .filter(file => file.endsWith('.mjs'))
  .sort()
  .map(file => ({ file, ...parseCase(readFileSync(fileURLToPath(new URL(file, directory)), 'utf8'), file) }));

/** The family each case belongs to, keyed by file name. */
export const families = JSON.parse(readFileSync(new URL('./eval/families.json', import.meta.url), 'utf8'));
