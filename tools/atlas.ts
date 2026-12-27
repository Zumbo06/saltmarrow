// Draws the picture atlas as SVG and packs it to BC7. Everything else that can be read comes with the finished models.
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { encodeBC7, mips } from './bc.ts';
import { writeKTX2 } from './ktx.ts';
import { ATLAS, ATLAS_SIZE, type Decal } from '../src/data/atlas.ts';

const ROOT = resolve(import.meta.dirname, '..'), INK = '#2a1d14', ROMAN = "'Bodoni MT','Baskerville Old Face',Georgia,serif";
const t = (x: number, y: number, s: string, size: number, o = '') => `<text x="${x}" y="${y}" font-size="${size}" ${o}>${s.replace(/&/g, '&amp;')}</text>`;

const enamel = (w: number, h: number, body: string) => `<rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="${Math.min(w, h) * .12}" fill="#ebe7d8"/><rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="${Math.min(w, h) * .09}" fill="none" stroke="#1d2a3a" stroke-width="3"/>${body}`;
const mid = 'text-anchor="middle"', bold = `${mid} font-weight="bold"`;

const ART: Record<Decal, () => string> = {
  flood: () => { let s = '<rect width="128" height="1056" fill="#e9e4d2"/><rect x="4" y="4" width="120" height="1048" fill="none" stroke="#1d2a3a" stroke-width="4"/>'; for (let i = 0; i <= 96; i++) { const y = 1040 - i * 128 / 12, ft = i % 12 === 0; if (i > 94) break; s += `<line x1="8" y1="${y}" x2="${ft ? 74 : i % 6 ? 28 : 46}" y2="${y}" stroke="${INK}" stroke-width="${ft ? 5 : 2}"/>`; if (ft && i) s += t(100, y + 16, String(i / 12), 46, bold); } return s; },
  plate_lodge: () => enamel(192, 96, t(96, 46, "PORTER'S", 28, bold) + t(96, 78, 'LODGE', 28, bold)),
  tag_a: () => enamel(64, 96, t(32, 64, 'A', 46, bold)), tag_b: () => enamel(64, 96, t(32, 64, 'B', 46, bold)), tag_c: () => enamel(64, 96, t(32, 64, 'C', 46, bold)),
};

export async function buildAtlas(preview = false) {
  const S = ATLAS_SIZE, body = (Object.keys(ART) as Decal[]).map((k) => { const [x, y, w, h] = ATLAS[k]; return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${k === 'flood' ? 1056 : h}" preserveAspectRatio="none" overflow="hidden">${ART[k]()}</svg>`; }).join('');
  const { data } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><g font-family="${ROMAN}" fill="${INK}">${body}</g></svg>`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = new Uint8Array(data); for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 8) { px[i] = 224; px[i + 1] = 214; px[i + 2] = 186; } // the colour under a cut-out must not bleed dark into the mips
  const size = writeKTX2(resolve(ROOT, 'public/house/atlas.ktx2'), 'BC7_SRGB', S, S, mips(px, S, S, 'srgb').map((m) => [encodeBC7(m.data, m.w, m.h)]));
  if (preview) { mkdirSync(resolve(ROOT, '.cache/shots'), { recursive: true }); await sharp(px, { raw: { width: S, height: S, channels: 4 } }).flatten({ background: '#556' }).resize(1400).png().toFile(resolve(ROOT, '.cache/shots/atlas.png')); }
  console.log(`atlas: ${(size / 1048576).toFixed(1)} MB`);
}
if (process.argv[1]?.endsWith('atlas.ts')) await buildAtlas(process.argv.includes('--preview'));
