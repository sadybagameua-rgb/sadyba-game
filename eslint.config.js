import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  {
    files: ['public/sw.js'],
    languageOptions: {
      globals: {
        Request: 'readonly',
        URL: 'readonly',
        caches: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        self: 'readonly',
      },
    },
  },
  {
    files: ['scripts/generate-pwa-icons.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
      },
    },
  },
  ...tseslint.configs.recommended,
);
