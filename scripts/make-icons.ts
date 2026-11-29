// Renders the app icon (scripts/icon.svg, a microphone) into the PNGs in
// public/icons/. Each size gets its own variant of the SVG: rounded corners
// or full-bleed, and the artwork shrunk where the platform needs a margin.
//   node scripts/make-icons.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';

const source = readFileSync(join(import.meta.dirname, 'icon.svg'), 'utf8');

function replaceOnce(svg: string, find: RegExp, replace: string): string {
  if (!find.test(svg)) throw new Error(`scripts/icon.svg: 找不到 ${find}`);
  return svg.replace(find, replace);
}

/** The SVG for one icon: `rounded` cuts transparent corners, `scale` shrinks the artwork around the centre. */
function variant(opts: { rounded: boolean; scale: number }): string {
  let svg = source;
  if (opts.rounded) svg = replaceOnce(svg, /<rect id="bg"/, '<rect id="bg" rx="113"');
  if (opts.scale !== 1) {
    const t = `translate(256 256) scale(${opts.scale}) translate(-256 -256)`;
    svg = replaceOnce(svg, /<g id="art">/, `<g id="art" transform="${t}">`);
  }
  return svg;
}

const out = join(import.meta.dirname, '..', 'public', 'icons');
mkdirSync(out, { recursive: true });
const icons: [string, number, { rounded: boolean; scale: number }][] = [
  ['icon-192.png', 192, { rounded: true, scale: 1 }],
  ['icon-512.png', 512, { rounded: true, scale: 1 }],
  // Maskable: full-bleed background, artwork shrunk into the 80 % safe zone.
  ['icon-maskable-512.png', 512, { rounded: false, scale: 0.8 }],
  // iOS rounds the corners itself and shows transparency as black.
  ['apple-touch-icon.png', 180, { rounded: false, scale: 0.92 }],
  ['favicon-32.png', 32, { rounded: true, scale: 1 }],
];
for (const [name, size, opts] of icons) {
  const png = new Resvg(variant(opts), { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(join(out, name), png);
  console.log(`public/icons/${name}`);
}
