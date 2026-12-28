// Question folding. Every term in the pack was folded with this function at build time —
// scripts/build-knowledge.mjs imports it rather than keeping a copy — so the runtime has
// exactly one definition of "the same words".
import { foldSpecial } from './fold.js';

export const normalize = text => foldSpecial(text)
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();
