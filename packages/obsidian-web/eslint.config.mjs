import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@next/next/no-img-element': 'off'
    }
  },
  globalIgnores([
    '.next/**',
    '.next-*/**',
    'dist-worker/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'playwright-report/**',
    'reel-*-report/**',
    '.reel-*-results/**',
    'test-results/**',
    'public/workers/**'
  ])
]);
