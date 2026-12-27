import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../common/src/lib', import.meta.url))
    }
  },
  test: {
    globals: true,
    include: ['src/**/*.spec.tsx', 'src/**/*.spec.ts', '../common/src/**/*.spec.ts'],
    coverage: { allowExternal: true, exclude: ['**/testing/**', '**/*.spec.ts', '**/*.spec.tsx'] },
    environment: 'jsdom',
    setupFiles: ['testing/setup.ts'],
    reporters: ['default', ['vitest-sonar-reporter', { outputFile: 'test-results/sonar.xml' }]]
  }
});
