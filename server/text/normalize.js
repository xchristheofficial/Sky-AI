// Question folding. Every term in the pack was folded with this function at build time,
// so the runtime has exactly one definition of "the same words".
export const normalize = text => text
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();
