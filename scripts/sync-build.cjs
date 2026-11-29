// Salin hasil build ui/dist ke folder assets/ yang di-deploy Worker.
// index.html aktif menunjuk bundle terbaru; bundle lama tidak dipakai.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const assets = path.join(root, 'assets');
const dist = path.join(root, 'ui', 'dist');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const entries = [...html.matchAll(/(?:src|href)="(\/assets\/index-[^"]+\.(?:js|css))"/g)].map(m => m[1]);
if (entries.length !== 2) throw Error('Missing compiled entry');
fs.cpSync(dist, assets, { recursive: true });
console.log(entries.join(' '));