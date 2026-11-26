import { build } from 'esbuild';

// One bundle for the browser, one for the server. Neither needs node_modules.
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'GWR',
  outfile: 'public/gwr.js',
  target: 'es2020',
  minify: true,
});

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: 'lib/gwr.mjs',
  target: 'node18',
});

console.log('built public/gwr.js and lib/gwr.mjs');
