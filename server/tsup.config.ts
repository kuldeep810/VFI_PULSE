import { defineConfig } from 'tsup';

// Bundles the server (and the @vfi/shared workspace source) into dist/.
export default defineConfig({
  entry: { index: 'src/index.ts', seed: 'src/scripts/seed.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: ['@vfi/shared'],
});
