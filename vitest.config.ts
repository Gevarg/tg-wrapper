import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.unit.spec.ts', 'tests/**/*.contract.spec.ts'],
    globals: false,
  },
});
