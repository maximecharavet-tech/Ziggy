import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ['.claude/worktrees/**', '.next/**', '.next-*/**', 'node_modules/**', 'supabase/functions/**', 'scripts/**', 'voice-engine/**', 'rust/**', 'src/lib/tv/wasm/**', 'src/lib/lutins/wasm/**', 'src/lib/creatures/wasm/**', 'src/games3d/zouip/wasm/**', 'src/games2d/sandbox/wasm/sandbox_core*', 'public/jeux/**', 'public/santa/asr/**', 'apps/**', 'next-env.d.ts'] },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
];

export default config;
