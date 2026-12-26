// Builds the iPhone/PWA version: the same single-file page, plus a manifest, a service
// worker for offline use, and the iOS home-screen bits.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'pwa-dist');
mkdirSync(outDir, { recursive: true });

const bundle = join(outDir, 'app.js');
await build({
  entryPoints: [join(here, 'src/main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'safari15',
  outfile: bundle,
  logLevel: 'warning',
});

const js = readFileSync(bundle, 'utf8');
let css = readFileSync(join(here, 'src/style.css'), 'utf8');
const b64 = (p) => readFileSync(p).toString('base64');
css = css.replace('__FONT400__', b64(join(here, 'fonts/IBMPlexSansArabic-Regular.woff2')));
css = css.replace('__FONT600__', b64(join(here, 'fonts/IBMPlexSansArabic-SemiBold.woff2')));

// iOS: the status bar and the home indicator sit over the page when it runs from the
// Home Screen, so the shell needs the safe-area insets. Android keeps its own padding.
css += `
@supports (padding: env(safe-area-inset-top)) {
  .app { padding-top: calc(20px + env(safe-area-inset-top)); }
  .tabs { padding-bottom: calc(8px + env(safe-area-inset-bottom)); }
}
html, body { -webkit-tap-highlight-color: transparent; }
`;

const page = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#0b0b0c">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="ورديتي">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" href="icons/icon-192.png" sizes="192x192">
<title>ورديتي</title>
<style>${css}</style></head>
<body><div id="root"></div><script>${js}</script>
<script>
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}
</script>
</body></html>`;

writeFileSync(join(outDir, 'index.html'), page);
// the bundle and the css are inlined into the page; don't ship loose copies
for (const f of ['app.js', 'app.css']) { try { (await import('node:fs')).unlinkSync(join(outDir, f)); } catch (e) {} }

const manifest = {
  name: 'ورديتي — جدول الورديات',
  short_name: 'ورديتي',
  lang: 'ar',
  dir: 'rtl',
  start_url: './',
  scope: './',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#0b0b0c',
  theme_color: '#0b0b0c',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(outDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

const sw = `// ورديتي — offline shell. Network first for the page so a new build shows up,
// cache first for the icons. Everything the app needs is inside index.html.
const CACHE = 'wardeya-v1';
const SHELL = ['./', './index.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;
writeFileSync(join(outDir, 'sw.js'), sw);

// icons are generated next to this script
mkdirSync(join(outDir, 'icons'), { recursive: true });
for (const f of ['icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png']) {
  copyFileSync(join(here, 'pwa-icons', f), join(outDir, 'icons', f));
}
console.log(`pwa built: index.html ${Buffer.byteLength(page)} bytes`);
