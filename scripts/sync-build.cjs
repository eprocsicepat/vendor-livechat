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
// Only the content-hashed Vite outputs qualify. No HTML, API routes or stable URLs.
const headers = path.join(assets, '_headers');
const marker = '# Generated cache rules for the current UI build';
const existing = fs.readFileSync(headers, 'utf8').split(marker)[0].trimEnd();
const files = fs.readdirSync(path.join(dist, 'assets'), {withFileTypes:true})
  .filter(entry => entry.isFile() && /^[\w.-]+-[\w-]{8}\.(js|css|woff2|webp|png)$/.test(entry.name))
  .map(entry => entry.name).sort();
const count = (existing.match(/^\//gm)||[]).length;
const rules = files.slice(0, Math.max(0, 100-count)).map(name =>
  '/assets/'+name+'\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'
);
fs.writeFileSync(headers, [existing,marker,...rules].join('\n\n')+'\n');
console.log(entries.join(' '));