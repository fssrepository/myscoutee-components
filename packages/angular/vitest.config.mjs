import { defineConfig } from 'vitest/config';

// Include shared sources mapped outside the Angular workspace.
export default defineConfig({ test: { coverage: { allowExternal: true } } });
