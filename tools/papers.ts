// Prints the tides into the almanac of Assets/papers.glb: high and low water in whole feet, as src/data/house.ts has them,
// so that the page, the gauge in the hall and the ring of the globe all say the same number. Everything else on the
// picture stays as it was painted.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { resolve } from 'node:path';
import { ALMANAC, NIGHT_IT_ROSE } from '../src/data/house.ts';

const ROOT = resolve(import.meta.dirname, '..'), FONT = "'Times New Roman','Liberation Serif',serif", INK = '#1b1413', RED = '#7a1511';
/** The two tables on the picture, 4096 wide: left edge, and the columns and rows from there. */
const PAGE = [1540, 2280], TOP = 3105, ROW = 92, HIGH = [281, 461], LOW = [461, 650], EDGE = 7;
type Box = [x: number, y: number, w: number, h: number];

const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(resolve(ROOT, 'Assets/papers.glb')), picture = doc.getRoot().listMaterials().find((m) => m.getBaseColorTexture())!.getBaseColorTexture()!.getImage()!;
const { data, info } = await sharp(picture).removeAlpha().raw().toBuffer({ resolveWithObject: true }), W = info.width; if (W !== 4096) throw new Error(`The papers are ${W} pixels wide now. The places of the tables in tools/papers.ts are for 4096.`);

/** Takes the old figures out of a cell: what is darker than the paper around it is filled in from there. */
function clean([x0, y0, w, h]: Box) {
  const at = (x: number, y: number) => ((y0 + y) * W + x0 + x) * 3, light = new Float32Array(w * h), known = new Uint8Array(w * h).fill(1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = at(x, y); light[y * w + x] = data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11; }
  const paper = [...light].sort((a, b) => a - b)[w * h * .7 | 0], REACH = 5; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (light[y * w + x] < paper * .8) for (let v = Math.max(0, y - REACH); v <= Math.min(h - 1, y + REACH); v++) for (let u = Math.max(0, x - REACH); u <= Math.min(w - 1, x + REACH); u++) known[v * w + u] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (known[y * w + x]) continue; const sum = [0, 0, 0]; let all = 0; for (let v = Math.max(0, y - 24); v < Math.min(h, y + 25); v += 2) for (let u = Math.max(0, x - 24); u < Math.min(w, x + 25); u += 2) { if (!known[v * w + u]) continue; const k = 1 / (4 + (u - x) ** 2 + (v - y) ** 2) ** 1.5, i = at(u, v); all += k; for (let c = 0; c < 3; c++) sum[c] += data[i + c] * k; } if (!all) continue; const i = at(x, y), grain = (Math.random() - .5) * 5; for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, sum[c] / all + grain)); }
}
let over = ''; const middle = (b: Box) => [b[0] + b[2] / 2, b[1] + b[3] / 2] as const;
ALMANAC.forEach(([day, , high, low], n) => {
  const x = PAGE[n >> 3], y = TOP + (n % 8) * ROW, cell = ([a, b]: number[]): Box => [x + a + EDGE, y + EDGE, b - a - 2 * EDGE, ROW - 2 * EDGE];
  for (const [col, feet] of [[HIGH, high], [LOW, low]] as const) { const b = cell(col), [mx, my] = middle(b); clean(b); over += `<text x="${mx}" y="${my + 15}" font-size="46" text-anchor="middle" fill="${INK}">${feet} ft</text>`; }
  if (day === NIGHT_IT_ROSE) { const [mx, my] = middle(cell(HIGH)); over += `<g fill="none" stroke="${RED}" stroke-linecap="round" transform="rotate(-3 ${mx} ${my})"><ellipse cx="${mx}" cy="${my}" rx="72" ry="41" stroke-width="8"/><path d="M${mx - 60} ${my - 27} Q${mx} ${my - 52} ${mx + 66} ${my - 22}" stroke-width="5"/></g>`; }
});
await sharp(data, { raw: { width: W, height: info.height, channels: 3 } }).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${info.height}"><g font-family="${FONT}" opacity=".94">${over}</g></svg>`) }]).jpeg({ quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(resolve(ROOT, 'public/models/papers_color.jpg'));
console.log(`papers: ${ALMANAC.length} nights printed, high water on the ${NIGHT_IT_ROSE}th is ${ALMANAC.find((a) => a[0] === NIGHT_IT_ROSE)![2]} ft`);
