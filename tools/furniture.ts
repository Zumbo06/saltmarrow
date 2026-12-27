// What no kit brings: salt, chains, loose paper, and the lamps, hung so that their flame is where the light was baked.
import { Vector3 } from 'three';
import { Kit, pick, rand, type P3 } from './kit.ts';
import type { Layer } from '../src/data/materials.ts';
import { WELL, type Lamp } from '../src/data/house.ts';

const T = (r: number, g = r, b = g): P3 => [r, g, b];
export const put = (k: Kit, x: number, y: number, z: number, ry: number, fn: () => void, tilt = 0, roll = 0) => k.at(x, y, z, ry, fn, 1, tilt, roll);

export function books(k: Kit, x: number, y: number, z: number, w: number, h: number, d = .2, gaps = .12) { // leather backs come from the texture; silhouettes vary in short runs
  let a = x - w / 2; const end = x + w / 2; while (a < end - .06) { const n = Math.min(end - a, rand(.12, .34)); if (rand() > gaps) { const H = h * rand(.72, .96), D = d * rand(.78, 1), u = Math.floor(rand(0, 16)) / 16; k.box(a + n / 2, y, z - (d - D) / 2 + (d - D) * .4, n - .004, H, D, 'books', { v: true, k: [1.55, 1 / H], uv: [u + n * .775, .5], b: .003, skip: 'yz', rz: rand() > .86 ? -.09 : 0 }); } else if (rand() > .5) for (let i = 0, yy = y; i < 3; i++, yy += .042) k.box(a + n / 2, yy, z, Math.min(n, .27) * rand(.8, 1), .04, d * .8, pick(['leather', 'leather', 'wool'] as const), { v: true, ry: rand(-.2, .2), t: T(rand(.4, 1), rand(.5, 1.4), rand(.5, 1.5)) }); a += n; }
}
export function bookcase(k: Kit, w: number, h: number, d = .32, full = .86, o: { base?: boolean; t?: P3 } = {}) {
  const L: Layer = 'mahogany', b = o.base === false ? .1 : .62, t = o.t; for (const x of [-1, 1]) { k.box(x * (w / 2 - .02), 0, 0, .04, h, d, L, { b: .004, t }); k.box(x * (w / 2 - .03), b, d / 2 + .006, .06, h - b - .1, .016, L, { b: .005, t }); } k.box(0, 0, -d / 2 + .008, w, h, .016, L, { t, skip: 'z' }); k.box(0, h - .03, .01, w + .04, .03, d + .04, L, { b: .008, t }); k.mould([-w / 2 - .01, h, d / 2], [w / 2 + .01, h, d / 2], [0, 0, 1], [[0, -.12], [.02, -.1], [.03, -.06], [.07, -.02], [.07, 0]], L, { t }); k.box(0, 0, .01, w, .09, d + .02, L, { b: .006, t });
  if (b > .3) { const n = Math.max(2, Math.round(w / .5)); k.box(0, b, .02, w, .03, d + .06, L, { b: .008, t }); for (let i = 0; i < n; i++) { const c = -w / 2 + (i + .5) * w / n; k.box(c, .11, d / 2, w / n - .02, b - .13, .02, L, { b: .004, t }); k.box(c, .17, d / 2 + .008, w / n - .14, b - .25, .02, L, { b: .01, t }); k.ball(c + (i & 1 ? -1 : 1) * (w / n / 2 - .04), b * .55, d / 2 + .02, .011, 'brass', { seg: 7 }); } }
  const rows = Math.max(1, Math.round((h - b - .12) / .34)), s = (h - b - .12) / rows; for (let i = 0; i < rows; i++) { const y = b + .03 + i * s; if (i) k.box(0, y - .025, 0, w - .08, .025, d - .02, L, { b: .003, t }); if (rand() < full + .1) books(k, 0, y, .02, w - .09, s - .06, d - .08, 1 - full); } k.solid(0, 0, 0, w, h, d, 1);
}

export const paper = (k: Kit, x: number, y: number, z: number, w = .21, h = .29, ry = 0) => k.at(x, y, z, ry, () => k.sheet(4, 4, (u, v) => [(u - .5) * w, .0015 + .004 * Math.max(0, u + v - 1.5), (.5 - v) * h], w, h, 'paper', { uv: [rand(0, 3), rand(0, 3)] }));

export function frond(k: Kit, L: number, w: number, lift: number, curl: number, t: P3) { k.sheet(2, 7, (u, v) => { const a = lift - v * curl, s = v * L, W = w * Math.sin(Math.PI * Math.min(1, .08 + v * .92)) ** .7; let y = 0, z = 0; const n = 6; for (let i = 0; i < n; i++) { const b = lift - v * curl * (i + .5) / n; y += Math.sin(b) * s / n; z += Math.cos(b) * s / n; } void a; return [(u - .5) * W, y - Math.abs(u - .5) * W * .3, z]; }, 1, 1, 'leaf', { two: true, t }); }
const hsh = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
/** Smooth value noise for lumpy shapes. */
export const lump = (x: number, y: number) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hsh(a, b) * (1 - s) + hsh(a + 1, b) * s) * (1 - t) + (hsh(a, b + 1) * (1 - s) + hsh(a + 1, b + 1) * s) * t; };
const SALT = (): P3 => { const v = rand(.62, .92); return [v, v * .97, v * .92]; };
/** Loose cube crystals; `at` gives the place of each one. */
export function crystals(k: Kit, n: number, size: number, at: () => P3) { for (let i = 0; i < n; i++) { const [x, y, z] = at(), s = size * rand(.3, 1) ** 1.5; k.box(x, y - s * .35, z, s * rand(.7, 1.3), s * rand(.6, 1.5), s * rand(.7, 1.3), 'salt', { ry: rand(0, 3), rx: rand(-.6, .6), rz: rand(-.6, .6), b: 0, v: true, t: SALT() }); } }
export function saltHeap(k: Kit, r: number, h: number, n = 14) {
  const q = rand(0, 90), f = (a: number, v: number): P3 => { const rr = v * r * (.72 + .5 * lump(Math.cos(a) * 1.7 + q, Math.sin(a) * 1.7)), x = Math.cos(a) * rr, z = Math.sin(a) * rr; return [x, Math.max(0, h * (1 - v * v) * (.45 + .9 * lump(x / r * 4 + q, z / r * 4)) + .008 * (1 - v)) - .003 * v, z]; };
  k.sheet(Math.round(16 + r * 20), Math.round(5 + r * 8), (u, v) => f(-u * Math.PI * 2, v), r * 4, r, 'salt', { t: [.74, .72, .68] }); crystals(k, Math.round(n * (1 + r * 3)), .02 + Math.min(.05, r * .1), () => f(rand(0, 6.28), rand(.15, 1.12)));
}
/** Crust that has grown up a wall or over an edge, in the frame of that wall. */
export function crust(k: Kit, w: number, h: number, thick = .05) {
  const q = rand(0, 90), top = (x: number) => h * .55 * Math.sqrt(Math.max(0, 1 - (x / w * 2) ** 2)) * (.5 + .4 * lump(x * 1.3 + q, 1) + .16 * lump(x * 6 + q, 3) + .1 * lump(x * 19 + q, 5)), dep = (x: number, y: number, t: number) => .003 + thick * Math.max(0, 1 - y / Math.max(.01, t)) ** .5 * (.35 + .8 * lump(x * 9 + q, y * 9)) * Math.min(1, (1 - Math.abs(x) / w * 2) * 5) * (1 + 2.2 * Math.max(0, 1 - y / .3)); // banked up at the foot, crumbling away at its edge
  k.sheet(Math.ceil(w * 22) + 4, Math.ceil(h * 7) + 4, (u, v) => { const x = (u - .5) * w, t = top(x); return [x, v * t, dep(x, v * t, t)]; }, w, h, 'salt', { t: [.72, .7, .66] }); crystals(k, Math.round(w * h * 60 + 12), .05, () => { const x = rand(-.48, .48) * w, t = top(x), y = rand(0, 1) ** 1.6 * t; return [x, y, dep(x, y, t)]; }); crystals(k, Math.round(w * 90), .026, () => { const x = rand(-.55, .55) * w, y = top(x) * rand(.86, 1.05) + rand(0, 1) ** 3 * .32 * h; return [x, y, .004]; });
}
export function chain(k: Kit, a: P3, b: P3, size = .05, layer: Layer = 'iron') { const A = new Vector3(...a), B = new Vector3(...b), L = A.distanceTo(B), n = Math.max(1, Math.round(L / (size * 1.45))), d = B.clone().sub(A).normalize(), ry = Math.atan2(d.x, d.z), rx = -Math.asin(d.y); for (let i = 0; i < n; i++) { const p = A.clone().lerp(B, (i + .5) / n); k.at(p.x, p.y, p.z, ry, () => { const q: P3[] = [], tw = i & 1 ? Math.PI / 2 : 0; for (let j = 0; j <= 10; j++) { const t = j / 10 * Math.PI * 2, u = Math.cos(t) * size * .42, z = Math.sin(t) * size * .85; q.push([u * Math.cos(tw), u * Math.sin(tw), z]); } k.tube(q, size * .11, layer, { seg: 5 }); }, 1, rx); } }
/** The lamp of the kits that belongs to an entry of the lamp list. Its flame hangs exactly at the entry, because the light comes from there. */
export function lamp(k: Kit, l: Lamp, ceiling: number) {
  const ry = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[l.dir ?? 's'], [x, y, z] = l.at, out = (d: number): [number, number] => [x - Math.sin(ry) * d, z - Math.cos(ry) * d];
  if (l.kind === 'sconce') { const [a, b] = out(.21); put(k, a, y - .1, b, ry, () => k.part('WallLamp')); } else if (l.kind === 'bulkhead') { const [a, b] = out(.16); put(k, a, y + .115, b, ry, () => k.part('CagedLamp')); }
  else if (l.kind === 'gasolier') { const s = l.power > 80 ? 1.5 : l.power > 50 ? 1.1 : l.power > 40 ? 1 : .8, top = y + .77 * s; put(k, x, top, z, .3, () => k.part('Chandelier', { s })); k.cyl([x, top - .02, z], [x, ceiling, z], .011, .011, 'brass', { seg: 7, caps: false }); k.lathe(x, ceiling - .07, z, [[.012, 0], [.05, .02], [.1, .055], [.11, .07]], 'brass', { seg: 16 }); }
  else if (l.kind === 'post') { const a = Math.atan2(WELL.centre[0] - x, WELL.centre[2] - z); put(k, x - Math.sin(a) * .5, y - 2.365, z - Math.cos(a) * .5, a, () => k.part('WellLampPost')); }
}
