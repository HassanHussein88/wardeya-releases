// Bundles the React page into one self-contained index.html for the WebView,
// with the Arabic font inlined so the app never needs the network.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'dist');
mkdirSync(outDir, { recursive: true });

const bundle = join(outDir, 'app.js');
await build({
  entryPoints: [join(here, 'src/main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'chrome100',
  outfile: bundle,
  logLevel: 'warning',
});

const js = readFileSync(bundle, 'utf8');
let css = readFileSync(join(here, 'src/style.css'), 'utf8');
const b64 = (p) => readFileSync(p).toString('base64');
css = css.replace('__FONT400__', b64(join(here, 'fonts/IBMPlexSansArabic-Regular.woff2')));
css = css.replace('__FONT600__', b64(join(here, 'fonts/IBMPlexSansArabic-SemiBold.woff2')));

const page = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#000000"><title>ورديتي</title>
<style>${css}</style></head>
<body><div id="root"></div><script>${js}</script></body></html>`;

writeFileSync(join(outDir, 'index.html'), page);
console.log(`index.html ${Buffer.byteLength(page)} bytes`);
