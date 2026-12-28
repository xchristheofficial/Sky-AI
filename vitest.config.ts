import { defineConfig } from 'vitest/config';

// Client suites only. The server modules run under `node --test` (see package.json),
// which keeps them free of jsdom and of any transform step.
export default defineConfig({
  // tests/client is outside tsconfig.app.json, so esbuild would fall back to the
  // classic JSX runtime and every component test would fail on a missing React.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    include: ['tests/client/**/*.test.{ts,tsx}'],
    reporters: 'default',
  },
});
