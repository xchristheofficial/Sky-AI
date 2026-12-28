#!/usr/bin/env node
/**
 * Build the instruction corpus from the pack.
 *
 *   npm run corpus                 # writes corpus/sky-corpus.jsonl + manifest.json
 *   npm run corpus -- --limit 500  # a sample, for a quick look
 *
 * Nothing here trains anything: this is the data a fine-tune would use, generated from the
 * snapshot so a pair cannot drift from what the app actually answers. See docs/training.md.
 */
import { join } from 'node:path';
import { build } from './corpus/index.js';

const args = process.argv.slice(2);
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : 0;
const manifest = build({ pack: join(process.cwd(), 'server', 'knowledge'), out: join(process.cwd(), 'corpus'), limit });
console.log(`corpus/ ${manifest.total} pairs · ${(manifest.bytes / 1e6).toFixed(1)} MB · `
  + Object.entries(manifest.byKind).map(([name, count]) => `${name} ${count}`).join(' · '));
