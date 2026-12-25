// Renders icon.svg to icon.ico and icon-mac.png with headless Chrome. Run: node assets/make-icon.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'icon-'));
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe', svg = readFileSync(join(here, 'icon.svg'), 'utf8');
const render = (s, art = s) => {
  const page = join(tmp, s + '.html'), out = join(tmp, s + '.png');
  writeFileSync(page, `<style>*{margin:0}svg{width:${art}px;height:${art}px;display:block;margin:${(s - art) / 2}px}</style>${svg}`);
  execFileSync(chrome, ['--headless=new', '--disable-gpu', '--force-device-scale-factor=1', '--default-background-color=00000000',
    `--user-data-dir=${join(tmp, 'p')}`, `--window-size=${s},${s}`, `--screenshot=${out}`, pathToFileURL(page).href], { stdio: 'ignore' });
  const png = readFileSync(out);
  if (png.readUInt32BE(16) !== s) throw new Error(`rendered ${png.readUInt32BE(16)}px, wanted ${s}px`);
  return png;
};
const pngs = [256, 64, 48, 32, 16].map(s => [s, render(s)]);
writeFileSync(join(here, 'icon-mac.png'), render(1024, 910));   // Apple's icons keep a margin
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
let at = head.length;
pngs.forEach(([s, p], i) => {
  const o = 6 + i * 16;
  head[o] = head[o + 1] = s % 256;
  head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(at, o + 12);
  at += p.length;
});
writeFileSync(join(here, 'icon.ico'), Buffer.concat([head, ...pngs.map(p => p[1])]));
