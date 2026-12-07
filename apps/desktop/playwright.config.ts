import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', testMatch: '**/*.spec.mjs', workers: 1, fullyParallel: false, retries: 0, timeout: 60000,
  expect: { timeout: 15000 }, reporter: 'list', outputDir: './test-results',
});
