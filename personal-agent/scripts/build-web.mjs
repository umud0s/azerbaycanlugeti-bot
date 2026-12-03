import { build } from 'esbuild';

await build({
  entryPoints: ['public/js/main.ts'],
  bundle: true,
  outfile: 'public/dist/app.js',
  format: 'iife',
  target: 'es2020',
  minify: true,
  sourcemap: false,
  logLevel: 'info',
});
