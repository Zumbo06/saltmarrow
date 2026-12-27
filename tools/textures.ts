// Synthesises the house materials: tileable colour + roughness (BC7) and normals (BC5), one array layer each.
import { resolve } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { encodeBC5, encodeBC7, mips } from './bc.ts';
import { writeKTX2 } from './ktx.ts';
import { Pool } from './pool.ts';
import { LAYERS, type Layer } from '../src/data/materials.ts';
import { BUILDING, MANOR } from '../src/data/models.ts';

const ROOT = resolve(import.meta.dirname, '..'), N = 1024, M = N * N, K = N - 1;
type F = Float32Array;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n, TAU = Math.PI * 2;
function hash(x: number, y: number, s: number) { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s + 7, 0x9e3779b1); h = Math.imul(h ^ h >>> 15, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) >>> 0) / 4294967296; }

function noise(fx: number, fy: number, s: number, out: F, amp: number) {
  const gx = new Float32Array(fx * fy), gy = new Float32Array(fx * fy); for (let i = 0; i < gx.length; i++) { const a = hash(i % fx, i / fx | 0, s) * TAU; gx[i] = Math.cos(a) * 1.5 * amp; gy[i] = Math.sin(a) * 1.5 * amp; }
  const X = new Int32Array(N), T = new Float32Array(N), U = new Float32Array(N); for (let x = 0; x < N; x++) { const p = x * fx / N; X[x] = p | 0; T[x] = p - X[x]; const t = T[x]; U[x] = t * t * t * (t * (t * 6 - 15) + 10); }
  for (let y = 0, i = 0; y < N; y++) {
    const p = y * fy / N, iy = p | 0, ty = p - iy, v = ty * ty * ty * (ty * (ty * 6 - 15) + 10), r0 = iy * fx, r1 = (iy + 1) % fy * fx;
    for (let x = 0; x < N; x++, i++) { const a = X[x], b = a + 1 === fx ? 0 : a + 1, t = T[x], u = U[x], n00 = gx[r0 + a] * t + gy[r0 + a] * ty, n10 = gx[r0 + b] * (t - 1) + gy[r0 + b] * ty, n01 = gx[r1 + a] * t + gy[r1 + a] * (ty - 1), n11 = gx[r1 + b] * (t - 1) + gy[r1 + b] * (ty - 1), l0 = n00 + (n10 - n00) * u, l1 = n01 + (n11 - n01) * u; out[i] += l0 + (l1 - l0) * v; }
  }
}
function fbm(fx: number, fy: number, oct: number, s: number, gain = .5): F { const o = new Float32Array(M); let a = 1, n = 0; for (let k = 0; k < oct && fx <= 512 && fy <= 512; k++) { noise(fx, fy, s * 31 + k, o, a); n += a; a *= gain; fx *= 2; fy *= 2; } for (let i = 0; i < M; i++) o[i] = o[i] / n * 1.4; return o; }
/** Worley cells: distance to the nearest point, gap to the second nearest, and the cell's random id. */
function cells(fx: number, fy: number, s: number, jit = 1) {
  const d = new Float32Array(M), g = new Float32Array(M), id = new Float32Array(M);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
    const px = x * fx / N, py = y * fy / N, cx = px | 0, cy = py | 0; let a = 9, b = 9, k = 0;
    for (let j = -1; j < 2; j++) for (let l = -1; l < 2; l++) { const wx = mod(cx + l, fx), wy = mod(cy + j, fy), dx = cx + l + .5 + (hash(wx, wy, s) - .5) * jit - px, dy = cy + j + .5 + (hash(wx, wy, s + 1) - .5) * jit - py, q = dx * dx + dy * dy; if (q < a) { b = a; a = q; k = wx * 131 + wy; } else if (q < b) b = q; }
    d[i] = Math.sqrt(a); g[i] = Math.sqrt(b) - d[i]; id[i] = hash(k, 5, s);
  }
  return { d, g, id };
}
const at = (A: F, x: number, y: number) => { const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, a = A[(iy & K) * N + (ix & K)], b = A[(iy & K) * N + (ix + 1 & K)], c = A[(iy + 1 & K) * N + (ix & K)], d = A[(iy + 1 & K) * N + (ix + 1 & K)]; return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty; };

class Px { r = 0; g = 0; b = 0; q = .6; h = 0; set(r: number, g: number, b: number) { this.r = r; this.g = g; this.b = b; return this; } mix(r: number, g: number, b: number, t: number) { this.r += (r - this.r) * t; this.g += (g - this.g) * t; this.b += (b - this.b) * t; return this; } mul(k: number) { this.r *= k; this.g *= k; this.b *= k; return this; } }
type Paint = (o: Px, i: number, u: number, v: number, x: number, y: number) => void;

/** Damp, stains and hairline cracks shared by the wall finishes. */
function decay(s: number) { return { big: fbm(3, 3, 6, s), mid: fbm(9, 9, 5, s + 1), fine: fbm(64, 64, 4, s + 2, .7), run: fbm(24, 2, 5, s + 3), crack: cells(5, 5, s + 4), bend: fbm(12, 12, 4, s + 5) }; }
const crackAt = (D: ReturnType<typeof decay>, i: number, x: number, y: number, w = .012) => (1 - ss(0, w, at(D.crack.g, x + D.bend[i] * 60, y + D.bend[(i + 5000) % M] * 60))) * ss(.05, .5, D.mid[i] + .15);

const PAINT: Partial<Record<Layer, () => Paint>> = {
  plaster_green: () => { const D = decay(11), brush = fbm(6, 200, 3, 15); return (o, i, _u, _v, x, y) => { const flake = ss(.36, .42, D.mid[i] * .8 + D.big[i] * .45 + D.fine[i] * .12), damp = ss(.05, .55, D.run[i] * .8 + D.big[(i + 400000) % M] * .6), c = crackAt(D, i, x, y), edge = flake * (1 - ss(.42, .47, D.mid[i] * .8 + D.big[i] * .45 + D.fine[i] * .12)); o.set(56, 71, 58).mul(1 + D.big[i] * .16 + D.fine[i] * .08 + brush[i] * .06).mix(22, 31, 26, damp * .6).mix(151, 143, 124, flake * .9).mul(1 + (D.fine[i] * .12) * flake).mix(16, 17, 14, c * .8 + edge * .35); o.q = .58 + D.fine[i] * .08 - damp * .34 + flake * .25; o.h = -flake * .9 + D.fine[i] * (.12 + flake * .35) + D.mid[i] * .7 + brush[i] * .12 - c * .8; }; },
  silver: () => { const w = fbm(5, 5, 6, 161), d = fbm(50, 50, 4, 162), sc = fbm(4, 256, 2, 163); return (o, i) => { const t = ss(-.1, .5, w[i] + d[i] * .3); o.set(176, 174, 166).mix(74, 66, 56, t * .62).mul(1 + d[i] * .08).mix(208, 206, 198, ss(.45, .7, sc[i]) * .2); o.q = .24 + t * .28 + d[i] * .06; o.h = d[i] * .06 + w[i] * .08; }; },
  enamel: () => { const w = fbm(4, 4, 6, 171), d = fbm(24, 24, 5, 172), cr = cells(26, 26, 173), run = fbm(16, 2, 5, 174); return (o, i) => { const chip = ss(.46, .5, w[i] * .7 + d[i] * .55), rim = ss(.4, .46, w[i] * .7 + d[i] * .55) * (1 - chip), craze = (1 - ss(0, .035, cr.g[i])) * ss(.0, .5, w[(i + 99999) % M]); o.set(206, 204, 191).mul(1 + d[i] * .03).mix(150, 134, 100, craze * .4 + ss(.15, .6, run[i]) * .3).mix(94, 52, 28, rim * .7).mix(36, 29, 25, chip); o.q = .1 + chip * .6 + rim * .3 + craze * .06 + ss(.1, .6, run[i]) * .14; o.h = -chip * .8 + w[i] * .15; }; },
  leather: () => { const c = cells(52, 52, 181), w = fbm(5, 5, 6, 182), d = fbm(90, 90, 3, 183), cr = cells(9, 9, 184); return (o, i) => { const gr = ss(0, .3, c.g[i]), worn = ss(.05, .55, w[i]), ck = (1 - ss(0, .03, cr.g[i])) * worn; o.set(80, 31, 25).mul(.62 + gr * .44 + d[i] * .1).mix(146, 88, 58, worn * .3).mix(24, 10, 8, ck * .7); o.q = .5 - gr * .1 + worn * .14 + d[i] * .05; o.h = gr * .28 - ck * .4 + w[i] * .3; }; },
  linen: () => weave(191, [186, 178, 158], [140, 122, 92], 96, .82), wool: () => weave(201, [44, 44, 50], [26, 26, 30], 80, .92, true),
  books: () => { const w = fbm(6, 6, 5, 211), d = fbm(80, 80, 3, 212), str = fbm(200, 4, 2, 213), tint = [[70, 24, 20], [38, 48, 36], [32, 34, 48], [92, 64, 36], [54, 32, 24], [84, 74, 56], [30, 26, 24], [64, 20, 30]]; return (o, i, u, v) => { const a = Math.floor(u * 16), t = u * 16 - a, id = hash(a, 0, 21), c = tint[Math.floor(id * 8)], round = Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)); let gold = 0, bump = 0; for (let k = 0; k < 5; k++) { const y = .12 + k * .19 + (hash(a, k, 22) - .5) * .02; bump = Math.max(bump, 1 - ss(.006, .012, Math.abs(v - y))); gold = Math.max(gold, 1 - ss(.0015, .003, Math.abs(Math.abs(v - y) - .017))); } const ty = mod(v * 40, 1), row = Math.floor(v * 40), txt = row > 25 && row < 30 && t > .22 && t < .78 && ty > .3 && ty < .75 && hash(Math.floor(u * 700), row, a) > .4 ? 1 : 0, label = row > 24 && row < 31 && t > .12 && t < .88 && id > .4 ? 1 : 0; const worn = ss(.1, .7, w[i]) + (1 - ss(0, .16, Math.min(t, 1 - t))) * .5; o.set(c[0], c[1], c[2]).mix(38, 12, 10, label * .7).mul(.7 + round * .4 + d[i] * .12 + str[i] * .06).mix(176, 134, 62, Math.max(gold, txt) * (.75 - worn * .3)).mix(124, 96, 68, worn * .25).mix(5, 4, 4, 1 - ss(0, .05, Math.min(t, 1 - t))); o.q = .56 + d[i] * .1 - gold * .2; o.h = round * 5 + bump * 1.1 + d[i] * .1; }; },
  soil: () => { const c = cells(26, 26, 221), c2 = cells(9, 9, 222), d = fbm(40, 40, 5, 223, .7), w = fbm(4, 4, 6, 224); return (o, i) => { const cl = 1 - ss(.1, .6, c.d[i]), leaf = ss(.62, .7, c2.id[i]) * (1 - ss(.24, .34, c2.d[i])); o.set(38, 29, 21).mul(.75 + cl * .5 + d[i] * .35 + c.id[i] * .2).mix(84, 58, 32, leaf * .75).mix(96, 92, 84, ss(.93, .95, c.id[i]) * cl).mul(1 - ss(0, .5, w[i]) * .3); o.q = .92 - ss(0, .5, w[i]) * .35; o.h = cl * 5 + d[i] * 2.4 + leaf * 2 + w[i] * 4; }; },
  leaf: () => { const w = fbm(5, 5, 5, 231), d = fbm(60, 60, 4, 232); return (o, i, u, v) => { const x = Math.abs(u - .5) * 2, mid = 1 - ss(.015, .05, x), side = mod(v * 9 - x * 1.6, 1), vein = (1 - ss(.02, .09, Math.min(side, 1 - side))) * (1 - x * .5), spot = ss(.35, .5, w[i] + d[i] * .2), dead = ss(.55, 1, x + w[i] * .5); o.set(44, 64, 34).mul(1 + w[i] * .3 + d[i] * .12).mix(96, 108, 62, mid * .7 + vein * .4).mix(92, 68, 32, dead * .6 + spot * .5); o.q = .38 + d[i] * .08 + dead * .3; o.h = -mid * 1.5 - vein * .9 + w[i] * .8; }; },
  salt: () => { const c = cells(40, 40, 241), c2 = cells(13, 13, 242), d = fbm(60, 60, 4, 243, .7), w = fbm(5, 5, 6, 244); return (o, i) => { const f = 1 - c.d[i], g = 1 - c2.d[i]; o.set(202, 198, 186).mul(.7 + f * .22 + g * .14 + d[i] * .08).mix(150, 132, 104, ss(.1, .6, w[i]) * .5).mix(170, 128, 112, ss(.3, .7, -w[i]) * .25); o.q = .52 + c.id[i] * .32; o.h = f * 2.2 + g * 4 + d[i] * .5; }; },
  flesh: () => { const w = fbm(5, 5, 6, 251), d = fbm(50, 50, 4, 252), v1 = fbm(7, 7, 6, 253, .55), c = cells(30, 30, 254); return (o, i) => { const vein = Math.pow(1 - Math.min(1, Math.abs(v1[i]) * 6), 3), pore = 1 - ss(0, .12, c.d[i]); o.set(182, 142, 124).mul(1 + w[i] * .16 + d[i] * .06).mix(116, 50, 48, ss(.05, .6, w[i]) * .45).mix(92, 78, 96, vein * .4).mix(206, 196, 178, ss(.35, .7, -w[i]) * .5); o.q = .34 + d[i] * .08 - ss(0, .5, w[i]) * .12; o.h = vein * .9 + w[i] * 3 - pore * .5 + d[i] * .25; }; },
  paper: () => { const w = fbm(4, 4, 6, 261), d = fbm(100, 100, 3, 262), f = cells(14, 14, 263); return (o, i) => { o.set(198, 180, 142).mul(1 + w[i] * .1 + d[i] * .05).mix(128, 92, 54, ss(.2, .7, w[i]) * .5 + ss(.9, .95, f.id[i]) * (1 - ss(.05, .2, f.d[i])) * .6); o.q = .88; o.h = d[i] * .1 + w[i] * .5; }; },
  coal: () => { const c = cells(14, 14, 271), c2 = cells(40, 40, 272), d = fbm(60, 60, 4, 273); return (o, i) => { const f = 1 - ss(0, .75, c.d[i]); o.set(20, 19, 19).mul(.6 + c.id[i] * .7 + c2.id[i] * .4).mix(66, 62, 58, ss(.3, .8, d[i]) * .4); o.q = .26 + c2.id[i] * .5; o.h = f * 14 + c2.id[i] * 1.6 + d[i] * .5; }; },
  painting: () => { const w = fbm(6, 3, 6, 281), wave = fbm(6, 34, 5, 282, .6), d = fbm(100, 100, 3, 283), cr = cells(60, 60, 284), cl = fbm(8, 5, 6, 285); return (o, i, u, v) => { const a = Math.floor(u * 2) + Math.floor(v * 2) * 2, x = mod(u * 2, 1), y = mod(v * 2, 1), hz = .56 + a * .02; // four seas, each with the same pale shape seen from another side
    if (y > hz) { const t = (y - hz) / (1 - hz); o.set(30, 42, 44).mix(12, 19, 22, t).mul(1 + wave[i] * (.5 + t)).mix(150, 158, 148, ss(.42, .7, wave[i]) * .5); } else { const t = y / hz; o.set(34, 38, 42).mix(112, 104, 84, t * t * .8).mul(1 + cl[i] * .55); }
    const cx = [.36, .6, .5, .7][a], wd = [.2, .11, .3, .15][a], ht = [.09, .19, .045, .13][a], q = (x - cx) / wd, top = ht * Math.sqrt(Math.max(0, 1 - q * q)) * (1 + .2 * Math.sin(q * (5 + a * 2))), hump = ss(0, .01, top - (hz - y)) * (y < hz + .02 ? 1 : 0); o.mix(142, 134, 120, hump * .8).mix(60, 60, 58, hump * ss(.3, 1, q) * .7);
    const hull = Math.abs(x - (cx + .33 * (a & 1 ? -1 : 1))) + Math.abs(y - hz) * 2; o.mix(12, 11, 10, 1 - ss(.012, .022, hull)); o.mul(1 + d[i] * .1 + w[i] * .1).mix(14, 11, 8, (1 - ss(0, .03, cr.g[i])) * .35).mix(70, 50, 24, .2); o.q = .32 + d[i] * .08; o.h = d[i] * .2 - (1 - ss(0, .04, cr.g[i])) * .3 + wave[i] * .2; }; },
};
function weave(s: number, a: number[], b: number[], n: number, rough: number, twill = false): Paint { const w = fbm(5, 5, 6, s), d = fbm(200, 200, 2, s + 1), t1 = fbm(4, 128, 3, s + 2), t2 = fbm(128, 4, 3, s + 3); return (o, i, u, v) => { const X = u * n, Y = v * n, over = twill ? mod(Math.floor(X) + Math.floor(Y), 4) < 2 : (Math.floor(X) + Math.floor(Y)) & 1, r = over ? Math.sin(mod(X, 1) * Math.PI) : Math.sin(mod(Y, 1) * Math.PI), th = over ? t2[i] : t1[i]; o.set(a[0], a[1], a[2]).mul(.66 + r * .4 + th * .22 + d[i] * .14).mix(b[0], b[1], b[2], ss(.05, .6, w[i]) * .5); o.q = rough + d[i] * .05; o.h = r * .35 + th * .12 + d[i] * .08 + w[i] * .8; }; }

/** Worker job: block data of every mip of one layer, plus its mean linear colour for the light baker. */
export function layer(name: Layer) {
  const paint = PAINT[name]!(), o = new Px(), A = new Uint8Array(M * 4), H = new Float32Array(M), n = new Uint8Array(M * 4), mean = [0, 0, 0], mm = LAYERS.find((l) => l.name === name)!.size * 1000 / N;
  const lin = (c: number) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { o.q = .6; o.h = 0; paint(o, i, (x + .5) / N, (y + .5) / N, x, y); A[i * 4] = Math.min(255, Math.max(0, o.r)); A[i * 4 + 1] = Math.min(255, Math.max(0, o.g)); A[i * 4 + 2] = Math.min(255, Math.max(0, o.b)); A[i * 4 + 3] = Math.min(255, Math.max(8, o.q * 255)); H[i] = o.h; if (!(i & 15)) { mean[0] += lin(A[i * 4]); mean[1] += lin(A[i * 4 + 1]); mean[2] += lin(A[i * 4 + 2]); } }
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const dx = (H[y * N + (x + 1 & K)] - H[y * N + (x - 1 & K)]) / (2 * mm), dy = (H[(y + 1 & K) * N + x] - H[(y - 1 & K) * N + x]) / (2 * mm), l = 127.5 / Math.hypot(dx, dy, 1); n[i * 4] = 128 - dx * l; n[i * 4 + 1] = 128 - dy * l; n[i * 4 + 2] = 127.5 + l; n[i * 4 + 3] = 255; }
  return { color: mips(A, N, N, 'srgb').map((m) => encodeBC7(m.data, m.w, m.h)), normal: mips(n, N, N, 'normal').map((m) => encodeBC5(m.data, m.w, m.h)), mean: mean.map((v) => v / (M / 16)), preview: mips(A, N, N, 'srgb', 3)[2].data };
}

/** Worker job: the same for a layer that comes as finished pictures. They are turned upside down, because here v runs upwards. Dark spots are taken for dirt and shine a little less. */
export async function picture(color: Uint8Array | null, normal: Uint8Array | null, rough: number): Promise<ReturnType<typeof layer>> {
  const sharp = (await import('sharp')).default, get = async (b: Uint8Array | null, grey: number[]) => new Uint8Array(b ? await sharp(b).resize(N, N).flip().ensureAlpha().raw().toBuffer() : Uint8Array.from({ length: M * 4 }, (_, i) => grey[i & 3])), A = await get(color, [120, 120, 116, 255]), n = await get(normal, [128, 128, 255, 255]), mean = [0, 0, 0], grey = (i: number) => A[i * 4] * .3 + A[i * 4 + 1] * .6 + A[i * 4 + 2] * .1; let mid = 0; for (let i = 0; i < M; i++) mid += grey(i) / M;
  for (let i = 0; i < M; i++) { A[i * 4 + 3] = Math.min(1, Math.max(.06, rough + (mid - grey(i)) / 255 * .45)) * 255; for (let c = 0; c < 3; c++) mean[c] += (A[i * 4 + c] / 255) ** 2.2 / M; }
  return { color: mips(A, N, N, 'srgb').map((m) => encodeBC7(m.data, m.w, m.h)), normal: mips(n, N, N, 'normal').map((m) => encodeBC5(m.data, m.w, m.h)), mean, preview: mips(A, N, N, 'srgb', 3)[2].data };
}

export async function buildTextures(pool: Pool, preview = false) {
  const materials = async (f: string) => { const src = resolve(ROOT, `Assets/${f}.glb`); return existsSync(src) ? (await new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(src)).getRoot().listMaterials() : []; }, [manor, kit] = await Promise.all([MANOR.file, BUILDING].map(materials));
  const out = await Promise.all(LAYERS.map((l) => { if (PAINT[l.name]) return pool.run<ReturnType<typeof layer>>('layer', l.name); const m = l.kit ? kit.find((x) => x.getName() === l.kit) : manor.find((x) => x.getName() === l.name); return pool.run<ReturnType<typeof layer>>('picture', (m?.getEmissiveTexture() ?? m?.getBaseColorTexture())?.getImage() ?? null, m?.getNormalTexture()?.getImage() ?? null, m?.getRoughnessFactor() ?? .8); }));
  // the sharpest level has a file of its own: the game starts without it and adds it while Ines walks the causeway
  const lv = out[0].color.map((_, m) => m), put = (name: 'color' | 'normal', format: 'BC7_SRGB' | 'BC5') => { const of = (ms: number[]) => ms.map((m) => out.map((o) => o[name][m])), f = (s: string) => resolve(ROOT, `public/house/surface_${name}${s}.ktx2`); return [writeKTX2(f(''), format, N / 2, N / 2, of(lv.slice(1))), writeKTX2(f('_top'), format, N, N, of([0]))]; }, [a, at] = put('color', 'BC7_SRGB'), [b, bt] = put('normal', 'BC5');
  mkdirSync(resolve(ROOT, '.cache/bake'), { recursive: true }); writeFileSync(resolve(ROOT, '.cache/bake/albedo.json'), JSON.stringify(out.map((o) => o.mean)));
  console.log(`textures: ${LAYERS.length} layers, ${((a + b) / 1048576).toFixed(1)} MB to start with and ${((at + bt) / 1048576).toFixed(1)} MB for the sharpest level`);
  if (preview) { const sharp = (await import('sharp')).default, c = 7, r = Math.ceil(out.length / c); mkdirSync(resolve(ROOT, '.cache/shots'), { recursive: true }); await sharp({ create: { width: c * 256, height: r * 256, channels: 3, background: '#000' } }).composite(out.map((o, i) => { const rgb = Buffer.alloc(256 * 256 * 3); for (let k = 0; k < 65536; k++) for (let j = 0; j < 3; j++) rgb[k * 3 + j] = o.preview[k * 4 + j]; return { input: rgb, raw: { width: 256, height: 256, channels: 3 as const }, left: i % c * 256, top: Math.floor(i / c) * 256 }; })).png().toFile(resolve(ROOT, '.cache/shots/textures.png')); }
}
if (isMainThread && process.argv[1]?.endsWith('textures.ts')) { const pool = new Pool(import.meta.url); await buildTextures(pool, process.argv.includes('--preview')); await pool.close(); }
