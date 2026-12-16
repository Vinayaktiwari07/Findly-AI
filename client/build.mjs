import { build } from 'esbuild';
import fs from 'node:fs';
const dir = '../static/';
const op = await build({
  entryPoints: ['src/main.jsx'],
  outfile: dir + 'app.js',
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2022',
  external: ['*.woff2', '*.webp'],
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'linked',
});
const html = (demo) =>
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#08755f"><title>Findly AI · Campus Lost &amp; Found</title><link rel="icon" href="./mark.svg"><link rel="stylesheet" href="./app.css"></head><body><div id="root"></div>' +
  (demo ? '<script>window.FINDLY_DEMO=true</script>' : '') +
  '<script src="./app.js"></script></body></html>';
fs.writeFileSync(dir + 'index.html', html(false));
fs.writeFileSync(dir + 'demo.html', html(true));
if (process.argv[2]) {
  let dest = process.argv[2];
  fs.cpSync(dir, dest, { recursive: true });
  fs.writeFileSync(dest + '/index.html', html(true));
}
