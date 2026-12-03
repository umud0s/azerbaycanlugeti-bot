import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['test/e2e/**/*.spec.ts'], testTimeout: 60000, hookTimeout: 60000, fileParallelism: false } });
