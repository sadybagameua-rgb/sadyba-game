import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 550,
  },
  test: {
    environment: 'node',
  },
});
