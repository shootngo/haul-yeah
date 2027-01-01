#!/usr/bin/env node
/**
 * Copy the GitHub Pages web app into native/www for the Android bundle.
 * Root web files are left unchanged. Native-only patches are applied to the copies.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const NATIVE = path.resolve(__dirname, '..');
const WWW = path.join(NATIVE, 'www');
const FONTS = path.join(NATIVE, 'fonts');

const SKIP = new Set([
  'native', '.git', 'node_modules', '.gitignore'
]);

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function injectBridge(html) {
  if (html.includes('native-bridge.js')) return html;
  if (html.includes('<head>')) {
    return html.replace('<head>', '<head>\n<script src="native-bridge.js"></script>');
  }
  return '<script src="native-bridge.js"></script>\n' + html;
}

function rewriteFontCss(css) {
  return css.replace(
    /@import url\('https:\/\/fonts\.googleapis\.com\/css2\?family=Barlow:[^']+'\);/,
    "/* Offline fonts for the Android bundle */\n@import url('fonts/haul-yeah-fonts.css');"
  );
}

function rewriteSdsFonts(html) {
  return html.replace(
    /<link href="https:\/\/fonts\.googleapis\.com\/css2\?family=Rajdhani:[^"]+" rel="stylesheet">/,
    '<link href="fonts/haul-yeah-fonts.css" rel="stylesheet">'
  );
}

function fontFaceCss() {
  const files = fs.readdirSync(FONTS).filter((f) => f.endsWith('.ttf')).sort();
  const faces = [];
  for (const file of files) {
    let family = 'sans-serif';
    let weight = '400';
    if (file.startsWith('barlowcondensed-')) {
      family = 'Barlow Condensed';
      if (file.includes('4873')) weight = '600';
      else if (file.includes('46r2')) weight = '700';
      else if (file.includes('47b1')) weight = '800';
    } else if (file.startsWith('barlow-')) {
      family = 'Barlow';
      if (file.includes('7cHpv4kjgoGqM7EPCw')) weight = '400';
      else if (file.includes('_-gc4A')) weight = '500';
      else if (file.includes('0-8c4A')) weight = '600';
      else if (file.includes('t-4c4A')) weight = '700';
    } else if (file.startsWith('rajdhani-')) {
      family = 'Rajdhani';
      if (file.includes('pb0EMOs')) weight = '500';
      else if (file.includes('pbYF8Os')) weight = '600';
      else if (file.includes('pa8FsOs')) weight = '700';
    } else if (file.startsWith('sourcesans3-')) {
      family = 'Source Sans 3';
      if (file.includes('461EN')) weight = '400';
      else if (file.includes('K61EN')) weight = '500';
      else if (file.includes('xm7FEN')) weight = '600';
    }
    faces.push(
      "@font-face{font-family:'" + family + "';font-style:normal;font-weight:" + weight +
      ";font-display:swap;src:url('" + file + "') format('truetype');}"
    );
  }
  return faces.join('\n') + '\n';
}

rmrf(WWW);
fs.mkdirSync(WWW, { recursive: true });

for (const name of fs.readdirSync(ROOT)) {
  if (SKIP.has(name) || name.startsWith('.')) continue;
  const src = path.join(ROOT, name);
  const stat = fs.statSync(src);
  if (!stat.isFile()) continue;
  copyFile(src, path.join(WWW, name));
}

const fontDest = path.join(WWW, 'fonts');
fs.mkdirSync(fontDest, { recursive: true });
for (const file of fs.readdirSync(FONTS)) {
  copyFile(path.join(FONTS, file), path.join(fontDest, file));
}
fs.writeFileSync(path.join(fontDest, 'haul-yeah-fonts.css'), fontFaceCss());

copyFile(path.join(NATIVE, 'bridge', 'native-bridge.js'), path.join(WWW, 'native-bridge.js'));

for (const name of fs.readdirSync(WWW)) {
  const dest = path.join(WWW, name);
  if (!fs.statSync(dest).isFile()) continue;
  if (name.endsWith('.html')) {
    let html = fs.readFileSync(dest, 'utf8');
    html = injectBridge(html);
    if (name === 'sds.html') html = rewriteSdsFonts(html);
    fs.writeFileSync(dest, html);
  }
  if (name === 'nickey-shared.css') {
    fs.writeFileSync(dest, rewriteFontCss(fs.readFileSync(dest, 'utf8')));
  }
}

const needed = ['index.html', 'haul-yeah.js', 'native-bridge.js', 'icon-512-2.png', 'mm-scene-1.webp'];
for (const n of needed) {
  if (!fs.existsSync(path.join(WWW, n))) {
    console.error('copy-web missing', n);
    process.exit(1);
  }
}
console.log('Copied web app into', WWW);
