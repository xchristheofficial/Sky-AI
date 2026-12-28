import { defineConfig } from 'vitest/config';

// Client logic only. The server modules run under `node --test` (see package.json),
// which keeps them free of jsdom and of any transform step.
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/client/**/*.test.ts'],
    reporters: 'default',
  },
});
