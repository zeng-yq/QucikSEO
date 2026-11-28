import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      '@lib': path.resolve(__dirname, 'lib'),
      '@components': path.resolve(__dirname, 'entrypoints/float-panel.content/components'),
      '@pages': path.resolve(__dirname, 'entrypoints/float-panel.content/pages'),
      '@hooks': path.resolve(__dirname, 'entrypoints/float-panel.content/hooks'),
    },
  },
});
