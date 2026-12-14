import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    fileParallelism: false, // each file starts its own in-memory MongoDB
    testTimeout: 30_000,
    hookTimeout: 180_000, // first run downloads the MongoDB binary
  },
});
