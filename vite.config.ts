import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/sadyba-game/',
  build: {
    chunkSizeWarningLimit: 550,
  },
  test: {
    environment: 'node',
  },
});
