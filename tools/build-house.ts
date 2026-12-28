// Builds the house: geometry -> light bake in Blender Cycles -> packed rooms for the game.
//   node tools/build-house.ts            everything
//   node tools/build-house.ts --quick    grainy light in a quarter of the time, for trying things out
//   node tools/build-house.ts --no-bake  reuse the last bake when the geometry has not changed, or fall back to flat light
import { resolve } from 'node:path';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isMainThread } from 'node:worker_threads';
import { MeshoptEncoder } from 'meshoptimizer';
import { DOORS, PICKUPS, ROOMS, type RoomId } from '../src/data/house.ts';
import { DECAL, LAYER } from '../src/data/materials.ts';
import { encodeBC6H, toHalf } from './bc.ts';
import { Kit, pack, Tri } from './kit.ts';
import { writeKTX2 } from './ktx.ts';
import { Pool } from './pool.ts';
import { buildProps } from './props.ts';
import { buildRoom } from './rooms.ts';
import { loadSets, piece, place } from './sets.ts';
import { loadStock, stock, type Kind } from './stock.ts';
import { ground } from './mesh.ts';
import { LOOSE, SET_MODELS } from '../src/data/models.ts';

const ROOT = resolve(import.meta.dirname, '..'), BAKE = resolve(ROOT, '.cache/bake'), OUT = resolve(ROOT, 'public/house');
const TILE = 1024, COLS = 5, SW = 2048; // lightmap atlas of the bake, and the width of the sample strip
export const PROBE_STEP = 1.4;
/** The causeway is baked far away from the house: the manor's outer walls stand where the real rooms are. */
const AWAY = 500, shift = (id: RoomId) => id === 'outside' ? AWAY : 0;
interface Placed { name: string; room: RoomId; m: number[]; parts: { node: number; count: number; sample: Int32Array }[] }
/** Everything of one kit in one room, or all its glass, or all its flames, joined and in world metres. */
interface Joined { kit: string; kind: Kind; P: Float32Array; N: Float32Array; UV: Float32Array; C: Float32Array; I: Uint32Array; sample: Int32Array | null }
interface Built { id: RoomId; kit: Kit; size: number; tile: [number, number]; uv1: Float32Array; sample: Int32Array; furniture: Joined[] }

function join(kit: Kit): Joined[] {
  const by = new Map<string, { kit: string; kind: Kind; list: { m: number[]; p: ReturnType<typeof stock>['pieces'][number] }[] }>(); for (const { name, m } of kit.parts) { const s = stock(name); for (const p of s.pieces) { const own = p.kind === 'main' || p.kind === 'picture', key = (own ? s.kit : '') + p.kind; (by.get(key) ?? by.set(key, { kit: own ? s.kit : '', kind: p.kind, list: [] }).get(key)!).list.push({ m, p }); } }
  return [...by.values()].map(({ kit: k, kind, list }) => { const nv = list.reduce((n, x) => n + x.p.P.length / 3, 0), ni = list.reduce((n, x) => n + x.p.I.length, 0), o: Joined = { kit: k, kind, P: new Float32Array(nv * 3), N: new Float32Array(nv * 3), UV: new Float32Array(nv * 2), C: new Float32Array(nv * 3), I: new Uint32Array(ni), sample: null }; let v = 0, i = 0; for (const { m, p } of list) { const P = p.P.slice(), N = p.N.slice(); place(P, N, m); o.P.set(P, v * 3); o.N.set(N, v * 3); o.C.set(p.C, v * 3); o.UV.set(p.UV, v * 2); for (let t = 0; t < p.I.length; t++) o.I[i + t] = p.I[t] + v; v += P.length / 3; i += p.I.length; } return o; });
}

function geometry(): Built[] {
  return ROOMS.map((r, n) => {
    const kit = buildRoom(r.id), size = pack(kit.charts, r.id === 'lodge' ? 64 : 40, TILE), N = kit.P.length / 3, uv1 = new Float32Array(N * 2), sample = new Int32Array(N).fill(-1);
    for (let i = 0; i < N; i++) { const c = kit.Q[i * 3]; if (c < 0) continue; const ch = kit.charts[c]; uv1[i * 2] = (ch.x + kit.Q[i * 3 + 1] * ch.w) / size; uv1[i * 2 + 1] = (ch.y + kit.Q[i * 3 + 2] * ch.h) / size; }
    return { id: r.id, kit, size, tile: [n % COLS, Math.floor(n / COLS)], uv1, sample, furniture: join(kit) };
  });
}

/** Probe grid of a room: x, y, z counts and the first position. Nothing but the front door moves outside, so its grid is coarse. */
export function grid(id: RoomId) { const b = ROOMS.find((r) => r.id === id)!.box, n = [0, 1, 2].map((k) => { const L = b[k + 3] - b[k]; return id === 'outside' ? Math.round(L / 6) : k === 1 ? Math.max(2, Math.min(6, Math.round(L / 1.5))) : Math.max(2, Math.round(L / PROBE_STEP)); }), o = [0, 1, 2].map((k) => b[k] + .25), s = [0, 1, 2].map((k) => (b[k + 3] - b[k] - .5) / (n[k] - 1)); return { n, o, s }; }
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function bakeInput(rooms: Built[], sets: Placed[]) {
  const albedo = JSON.parse(readFileSync(resolve(BAKE, 'albedo.json'), 'utf8')) as number[][], P: number[] = [], C: number[] = [], UV: number[] = [], I: number[] = [], M: number[] = [], SP: number[] = [], SN: number[] = [], seen = new Map<string, number>(); const rows = Math.ceil(rooms.length / COLS), aw = COLS * TILE, ah = rows * TILE;
  rooms.forEach((r) => {
    const k = r.kit, base = new Map<number, number>(), used = (v: number) => { let i = base.get(v); if (i === undefined) { i = P.length / 3; base.set(v, i); P.push(k.P[v * 3] + shift(r.id), k.P[v * 3 + 1], k.P[v * 3 + 2]); const a = k.D[v * 2] === DECAL ? [.6, .55, .45] : albedo[k.D[v * 2]], m = k.D[v * 2] === LAYER.brass || k.D[v * 2] === LAYER.silver ? .6 : 1; for (let c = 0; c < 3; c++) C.push(Math.min(.85, a[c] * k.C[v * 4 + c] * m)); const lm = k.Q[v * 3] >= 0; UV.push(lm ? (r.tile[0] * TILE + r.uv1[v * 2] * r.size) / aw : 0, lm ? (r.tile[1] * TILE + r.uv1[v * 2 + 1] * r.size) / ah : 0); } return i; };
    for (let t = 0; t < k.T.length; t++) { const a = k.I[t * 3], e = k.D[a * 2 + 1]; if (k.T[t] === Tri.Relief || e || k.D[a * 2] === DECAL) continue; for (let j = 0; j < 3; j++) I.push(used(k.I[t * 3 + j])); M.push(k.Q[a * 3] >= 0 ? 1 : 0); }
    for (let v = 0; v < r.sample.length; v++) { if (k.Q[v * 3] >= 0) continue; const s = k.S.slice(v * 3, v * 3 + 3), n = k.L.get(v) ?? k.N.slice(v * 3, v * 3 + 3), key = s.map((x) => Math.round(x * 60)).join() + ':' + n.map((x) => Math.round(x * 5)).join(); let i = seen.get(key); if (i === undefined) { i = SP.length / 3; seen.set(key, i); SP.push(s[0] + shift(r.id), s[1], s[2]); SN.push(...n); } r.sample[v] = i; }
    seen.clear();
  });
  // finished models throw shadows and coloured light, and are lit per vertex like the small things
  const cast = (p: Float32Array, col: Float32Array, idx: Uint32Array) => { const base = P.length / 3; for (let i = 0; i < p.length; i++) { P.push(p[i]); C.push(col[i]); } for (let i = 0; i < p.length / 3; i++) UV.push(0, 0); for (const i of idx) I.push(base + i); for (let t = 0; t < idx.length; t += 3) M.push(0); };
  const receive = (p: Float32Array, n: Float32Array, cells: number) => { const sample = new Int32Array(p.length / 3); for (let v = 0; v < sample.length; v++) { const a = [0, 1, 2].map((c) => p[v * 3 + c] + n[v * 3 + c] * .006), key = a.map((x) => Math.round(x * cells)).join() + ':' + [0, 1, 2].map((c) => Math.round(n[v * 3 + c] * 2.5)).join(); let i = seen.get(key); if (i === undefined) { i = SP.length / 3; seen.set(key, i); SP.push(...a); SN.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); } sample[v] = i; } return sample; };
  for (const s of sets) for (const part of piece(s.name)) { const p = part.P.slice(), n = part.N.slice(); place(p, n, s.m); if (part.blocks) cast(p, part.C, part.I); if (part.lit) s.parts.push({ node: part.node, count: p.length / 3, sample: receive(p, n, 50) }); }
  for (const r of rooms) { seen.clear(); for (const f of r.furniture) if (f.kind === 'main' || f.kind === 'picture') { cast(f.P, f.C, f.I); f.sample = receive(f.P, f.N, 40); } }

  const vertexSamples = SP.length / 3, probes: Record<string, number> = {};
  for (const r of rooms) { probes[r.id] = SP.length / 3; const g = grid(r.id); for (let y = 0; y < g.n[1]; y++) for (let z = 0; z < g.n[2]; z++) for (let x = 0; x < g.n[0]; x++) for (const a of AXES) { SP.push(g.o[0] + x * g.s[0] + shift(r.id), g.o[1] + y * g.s[1], g.o[2] + z * g.s[2]); SN.push(...a); } }
  const doors = DOORS.filter((d) => d.kind !== 'open' && !d.set).flatMap((d) => (d.id === 'front' ? [0, AWAY] : [0]).map((o) => ({ at: [d.at[0] + o, d.at[1], d.at[2]], along: d.along, w: d.w, h: d.h }))), sh = Math.ceil(SP.length / 3 / SW);
  const f = (n: string, a: ArrayBufferView) => writeFileSync(resolve(BAKE, n), new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); f('p.bin', new Float32Array(P)); f('c.bin', new Float32Array(C)); f('uv.bin', new Float32Array(UV)); f('i.bin', new Uint32Array(I)); f('m.bin', new Uint8Array(M)); f('sp.bin', new Float32Array(SP)); f('sn.bin', new Float32Array(SN));
  const info = { atlas: [aw, ah], strip: [SW, sh], doors, rooms: ROOMS.map((r) => { const o = shift(r.id), b = r.box; return { id: r.id, box: [b[0] + o, b[1], b[2], b[3] + o, b[4], b[5]], windows: r.windows, lamps: r.lamps.map((l) => ({ ...l, at: [l.at[0] + o, l.at[1], l.at[2]] })) }; }) }; writeFileSync(resolve(BAKE, 'scene.json'), JSON.stringify(info));
  const h = createHash('sha1'); for (const n of ['p', 'c', 'uv', 'i', 'sp']) h.update(readFileSync(resolve(BAKE, n + '.bin'))); h.update(JSON.stringify(info)); h.update(readFileSync(resolve(ROOT, 'tools/bake.py')));
  console.log(`bake input: ${(I.length / 3e3).toFixed(0)}k triangles, ${(vertexSamples / 1e3).toFixed(0)}k vertex samples, ${((SP.length / 3 - vertexSamples) / 6).toFixed(0)} probes`);
  return { probes, sh, aw, ah, key: h.digest('hex') };
}

export function blender(script: string, args: string[] = []): Promise<void> {
  const exe = process.env.BLENDER_PATH ?? ['E:/SteamLibrary/steamapps/common/Blender/blender.exe', 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'].find((p) => existsSync(p)); if (!exe) throw new Error('Blender was not found. Set BLENDER_PATH.');
  const tmp = resolve(ROOT, '.cache/tmp'), cfg = resolve(ROOT, '.cache/blender'); mkdirSync(tmp, { recursive: true }); mkdirSync(cfg, { recursive: true });
  return new Promise((ok, no) => { const p = spawn(exe, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', resolve(ROOT, script), '--', ...args], { env: { ...process.env, BLENDER_USER_RESOURCES: cfg, TEMP: tmp, TMP: tmp }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; const eat = (b: Buffer) => { const s = b.toString(); log += s; for (const l of s.split('\n')) if (l.startsWith('bake:')) console.log(l.trim()); }; p.stdout.on('data', eat); p.stderr.on('data', eat); p.on('exit', (c) => { writeFileSync(resolve(ROOT, '.cache/bake/blender.log'), log); if (c) no(new Error(`Blender stopped with ${c}\n${log.slice(-2500)}`)); else ok(); }); });
}

// ---------------------------------------------------------------- packing (worker jobs)
/** One tile of the baked atlas -> BC6H, with the empty border filled from its neighbours. */
export function lightmap(file: string, aw: number, tx: number, ty: number, size: number) {
  const src = new Float32Array(readFileSync(file).buffer.slice(0)), px = new Float32Array(size * size * 3), has = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const s = ((ty * TILE + y) * aw + tx * TILE + x) * 4, d = y * size + x; if (src[s + 3] > .5) { has[d] = 1; for (let c = 0; c < 3; c++) px[d * 3 + c] = src[s + c]; } }
  for (let pass = 0; pass < 4; pass++) { const h0 = has.slice(); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const d = y * size + x; if (h0[d]) continue; let n = 0, r = 0, g = 0, b = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Yy = y + j; if (X < 0 || Yy < 0 || X >= size || Yy >= size) continue; const q = Yy * size + X; if (h0[q]) { n++; r += px[q * 3]; g += px[q * 3 + 1]; b += px[q * 3 + 2]; } } if (n) { px[d * 3] = r / n; px[d * 3 + 1] = g / n; px[d * 3 + 2] = b / n; has[d] = 1; } } }
  return encodeBC6H(px.map((v) => Math.max(0, v)), size, size);
}
/** Reflection panorama with a chain of ever blurrier levels. */
export function panorama(file: string, w: number, h: number) {
  const s = new Float32Array(readFileSync(file).buffer.slice(0)); let px: Float32Array = new Float32Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.min(40, s[i * 4 + c]);
  const out: Uint8Array[] = [], sigma = [0, .05, .13, .28, .5, .8]; const W = w, H = h;
  for (let m = 0; m < sigma.length; m++) { const mw = W >> m, mh = H >> m; let q = new Float32Array(mw * mh * 3); if (!m) q.set(px); else {
    const dirs = 40, sg = sigma[m]; for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const th = (y + .5) / mh * Math.PI, ph = (x + .5) / mw * Math.PI * 2, st = Math.sin(th), n = [Math.cos(ph) * st, Math.cos(th), Math.sin(ph) * st], a = Math.abs(n[1]) < .9 ? [0, 1, 0] : [1, 0, 0]; const t = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], tl = Math.hypot(...t); for (let c = 0; c < 3; c++) t[c] /= tl; const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; let W0 = 0, r = 0, g = 0, bl = 0; const src = m > 1 ? prev! : { d: px, w: W, h: H };
      for (let i = 0; i < dirs; i++) { const rr = Math.sqrt((i + .5) / dirs) * sg * 2, an = i * 2.39996, cx = Math.cos(an) * rr, cy = Math.sin(an) * rr, v = [0, 1, 2].map((c) => n[c] + t[c] * cx + b[c] * cy), vl = Math.hypot(...v), wt = Math.exp(-rr * rr / (2 * sg * sg)); const u = ((Math.atan2(v[2], v[0]) / (2 * Math.PI)) % 1 + 1) % 1, w2 = Math.acos(Math.max(-1, Math.min(1, v[1] / vl))) / Math.PI, sx = Math.min(src.w - 1, u * src.w | 0), sy = Math.min(src.h - 1, w2 * src.h | 0), k = (sy * src.w + sx) * 3; r += src.d[k] * wt; g += src.d[k + 1] * wt; bl += src.d[k + 2] * wt; W0 += wt; }
      const d = (y * mw + x) * 3; q[d] = r / W0; q[d + 1] = g / W0; q[d + 2] = bl / W0; } }
    var prev: { d: Float32Array; w: number; h: number } | undefined = { d: q, w: mw, h: mh }; out.push(encodeBC6H(q, mw, mh)); }
  return out;
}

const RANGE = 16, LOW = -12; // shared exponent of the vertex light: 2^-12 .. 2^4
function lightCode(o: Uint8Array, i: number, r: number, g: number, b: number) { const m = Math.max(r, g, b, 2 ** LOW), e = Math.min(255, Math.max(0, Math.ceil((Math.log2(m) - LOW) / RANGE * 255))), s = 2 ** (e / 255 * RANGE + LOW); o[i] = Math.min(255, r / s * 255); o[i + 1] = Math.min(255, g / s * 255); o[i + 2] = Math.min(255, b / s * 255); o[i + 3] = e; }
export interface MeshOut { bytes: Uint8Array; head: { nv: number; ni: number; /** how many of the indices, at the end, belong to the removable part */ cover?: number; min: number[]; scale: number; at: Record<string, [number, number, number]>; ranges?: Record<string, [number, number]> } }
/** Quantises, reorders and compresses one kit. `lit` gives the baked light of a vertex. */
export function encodeMesh(k: Kit, uv1: Float32Array | null, lit: ((v: number) => [ArrayLike<number>, ArrayLike<number>, number] | null) | null, ranges?: Record<string, [number, number]>): MeshOut {
  const tri: number[] = [], over: number[] = []; for (let t = 0; t < k.T.length; t++) if (k.T[t] !== Tri.BakeOnly) (k.T[t] === Tri.Cover ? over : tri).push(k.I[t * 3], k.I[t * 3 + 1], k.I[t * 3 + 2]);
  let idx = new Uint32Array(tri), remap: Uint32Array, nv: number; const N0 = k.P.length / 3; if (ranges) { remap = new Uint32Array(N0).map((_, i) => i); nv = N0; } else { [remap, nv] = MeshoptEncoder.reorderMesh(idx, true, true); }
  if (over.length) { const more = new Uint32Array(over), [to, n] = MeshoptEncoder.reorderMesh(more, true, true), first = nv; for (let v = 0; v < to.length; v++) if (to[v] !== 0xffffffff) remap[v] = first + to[v]; idx = Uint32Array.from([...idx, ...more.map((i) => i + first)]); nv += n; }
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < k.P.length; i++) { min[i % 3] = Math.min(min[i % 3], k.P[i]); max[i % 3] = Math.max(max[i % 3], k.P[i]); } const scale = Math.max(...max.map((v, i) => v - min[i])) || 1;
  const pos = new Uint16Array(nv * 4), nrm = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), u1 = new Uint16Array(nv * 4), tint = new Uint8Array(nv * 4), A = new Uint8Array(nv * 4), B = new Uint8Array(nv * 4);
  for (let v = 0; v < N0; v++) { const o = remap[v]; if (o === 0xffffffff) continue; const map = !!uv1 && k.Q[v * 3] >= 0;
    for (let c = 0; c < 3; c++) { pos[o * 4 + c] = Math.round((k.P[v * 3 + c] - min[c]) / scale * 65535); nrm[o * 4 + c] = Math.round(k.N[v * 3 + c] * 127); tint[o * 4 + c] = Math.min(255, Math.round(k.C[v * 4 + c] * 127.5)); } u1[o * 4 + 2] = k.D[v * 2] | k.D[v * 2 + 1] << 6 | (map ? 1 : 0) << 10; tint[o * 4 + 3] = k.C[v * 4 + 3] * 255; uv[o * 2] = k.UV[v * 2]; uv[o * 2 + 1] = k.UV[v * 2 + 1]; if (map) { u1[o * 4] = Math.round(uv1![v * 2] * 65535); u1[o * 4 + 1] = Math.round(uv1![v * 2 + 1] * 65535); }
    const l = map ? null : lit?.(v); if (l) { lightCode(A, o * 4, l[0][l[2]], l[0][l[2] + 1], l[0][l[2] + 2]); lightCode(B, o * 4, l[1][l[2]], l[1][l[2] + 1], l[1][l[2] + 2]); } }
  const parts: Uint8Array[] = [], at: Record<string, [number, number, number]> = {}; let off = 0; const add = (n: string, a: Uint8Array, count: number, size: number, mode: string) => { const e = MeshoptEncoder.encodeGltfBuffer(a, count, size, mode); at[n] = [off, e.byteLength, size]; off += e.byteLength; parts.push(e); }, raw = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  add('index', raw(idx), idx.length, 4, 'TRIANGLES'); add('position', raw(pos), nv, 8, 'ATTRIBUTES'); add('normal', raw(nrm), nv, 4, 'ATTRIBUTES'); add('uv', raw(uv), nv, 8, 'ATTRIBUTES'); add('tint', tint, nv, 4, 'ATTRIBUTES'); add('maps', raw(u1), nv, 8, 'ATTRIBUTES'); if (lit) { add('litA', A, nv, 4, 'ATTRIBUTES'); add('litB', B, nv, 4, 'ATTRIBUTES'); }
  const bytes = new Uint8Array(off); let q = 0; for (const p of parts) { bytes.set(p, q); q += p.byteLength; } return { bytes, head: { nv, ni: idx.length, ...(over.length ? { cover: over.length } : {}), min, scale, at, ranges } };
}
/** Furniture in the same packing as the rooms, with its own coordinates for its own pictures. */
function encodeFurniture(f: Joined, light: (o: Uint8Array, i: number, set: 0 | 1, sample: number) => void, from: number) {
  const idx = f.I.slice(), N0 = f.P.length / 3, [remap, nv] = MeshoptEncoder.reorderMesh(idx, true, true), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < f.P.length; i++) { min[i % 3] = Math.min(min[i % 3], f.P[i]); max[i % 3] = Math.max(max[i % 3], f.P[i]); } const scale = Math.max(...max.map((v, i) => v - min[i])) || 1, pos = new Uint16Array(nv * 4), nrm = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), A = new Uint8Array(nv * 4), B = new Uint8Array(nv * 4);
  for (let v = 0; v < N0; v++) { const o = remap[v]; if (o === 0xffffffff) continue; for (let c = 0; c < 3; c++) { pos[o * 4 + c] = Math.round((f.P[v * 3 + c] - min[c]) / scale * 65535); nrm[o * 4 + c] = Math.round(f.N[v * 3 + c] * 127); } uv[o * 2] = f.UV[v * 2] * 65535; uv[o * 2 + 1] = f.UV[v * 2 + 1] * 65535; if (f.sample) { light(A, o * 4, 0, f.sample[v]); light(B, o * 4, 1, f.sample[v]); } }
  const parts: Uint8Array[] = [], at: Record<string, [number, number, number]> = {}; const add = (n: string, a: ArrayBufferView, count: number, size: number, mode = 'ATTRIBUTES') => { const e = MeshoptEncoder.encodeGltfBuffer(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), count, size, mode); at[n] = [from, e.byteLength, size]; from += e.byteLength; parts.push(e); }; add('index', idx, idx.length, 4, 'TRIANGLES'); add('position', pos, nv, 8); add('normal', nrm, nv, 4); add('uv', uv, nv, 4); if (f.sample) { add('litA', A, nv, 4); add('litB', B, nv, 4); } return { parts, from, head: { kit: f.kit, kind: f.kind, nv, ni: idx.length, min, scale, at } };
}
/** Height of the surface below a point, so nothing hovers over a table or sinks into it. */
function drop(r: Built, x: number, y: number, z: number) { const k = r.kit; let best = -Infinity; for (const f of r.furniture) if (f.kind === 'main') best = Math.max(best, ground(f, x, z, y + .16) ?? -Infinity); for (let t = 0; t < k.T.length; t++) { const [a, b, c] = [0, 1, 2].map((j) => k.I[t * 3 + j] * 3), P = k.P; const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (Math.abs(d) < 1e-9) continue; const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d; if (u < 0 || v < 0 || u + v > 1) continue; const h = u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1]; if (h <= y + .16 && h > best) best = h; } return best; }

export async function buildHouse(pool: Pool, mode: 'full' | 'quick' | 'none' = 'full') {
  await MeshoptEncoder.ready; mkdirSync(BAKE, { recursive: true }); mkdirSync(OUT, { recursive: true }); const t0 = performance.now(); await Promise.all([loadSets(), loadStock()]); const rooms = geometry(), sets = rooms.flatMap((r) => r.kit.placed.map((s): Placed => ({ ...s, room: r.id, parts: [] }))), inp = bakeInput(rooms, sets), stamp = resolve(BAKE, 'done.txt'), done = () => existsSync(stamp) ? readFileSync(stamp, 'utf8') : '', match = () => done() === inp.key || mode !== 'full' && done() === inp.key + ' quick';
  if (!match() && mode !== 'none') { rmSync(stamp, { force: true }); await blender('tools/bake.py', mode === 'quick' ? ['quick'] : []); writeFileSync(stamp, inp.key + (mode === 'quick' ? ' quick' : '')); } const baked = match(); if (!baked) console.log('house: no matching light bake, using flat light');
  const read = (n: string) => new Float32Array(readFileSync(resolve(BAKE, n)).buffer.slice(0)), sa = baked ? read('strip_a.f32') : null, sb = baked ? read('strip_b.f32') : null, flat = [.12, .13, .15, 1];
  if (baked) { const jobs = rooms.map(async (r) => { const [a, b] = await Promise.all(['a', 'b'].map((s) => pool.run<Uint8Array>('lightmap', resolve(BAKE, `atlas_${s}.f32`), inp.aw, r.tile[0], r.tile[1], r.size))); writeKTX2(resolve(OUT, `${r.id}_light.ktx2`), 'BC6H', r.size, r.size, [[a, b]]); }); const pano = await Promise.all(rooms.flatMap((r) => ['a', 'b'].map((s) => pool.run<Uint8Array[]>('panorama', resolve(BAKE, `pano_${r.id}_${s}.f32`), 256, 128)))); await Promise.all(jobs); writeKTX2(resolve(OUT, 'reflections.ktx2'), 'BC6H', 256, 128, pano[0].map((_, m) => pano.map((p) => p[m]))); }
  const index: Record<string, unknown> = { probes: {}, rooms: {}, baked }, light = (o: Uint8Array, i: number, src: Float32Array | null, at: number) => src ? lightCode(o, i, src[at], src[at + 1], src[at + 2]) : lightCode(o, i, flat[0], flat[1], flat[2]); let total = 0, lit = 0, stuff = 0;
  for (const r of rooms) {
    const m = encodeMesh(r.kit, r.uv1, (v) => sa ? [sa, sb!, r.sample[v] * 4] : [flat, flat, 0]); writeFileSync(resolve(OUT, `${r.id}.bin`), m.bytes); total += m.bytes.byteLength;
    const g = grid(r.id), n = g.n[0] * g.n[1] * g.n[2], sh = new Uint16Array(n * 24); for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) { const src = s ? sb : sa; for (let c = 0; c < 3; c++) { const e = [0, 1, 2, 3, 4, 5].map((a) => src ? src[(inp.probes[r.id] + i * 6 + a) * 4 + c] : flat[c]), avg = (e[0] + e[1] + e[2] + e[3] + e[4] + e[5]) / 6; const o = (i * 2 + s) * 12 + c * 4; sh[o] = toHalf((e[0] - e[1]) / 2); sh[o + 1] = toHalf((e[2] - e[3]) / 2); sh[o + 2] = toHalf((e[4] - e[5]) / 2); sh[o + 3] = toHalf(avg); } }
    const things: Uint8Array[] = [], furniture = []; let end = 0; for (const f of r.furniture) { const e = encodeFurniture(f, (o, i, set, s) => light(o, i, set ? sb : sa, s * 4), end); end = e.from; things.push(...e.parts); furniture.push(e.head); } if (end) writeFileSync(resolve(OUT, `${r.id}_furniture.bin`), Buffer.concat(things)); stuff += end;
    (index.rooms as Record<string, unknown>)[r.id] = { ...m.head, furniture, light: r.size, grid: g, sh: Buffer.from(sh.buffer).toString('base64'), colliders: r.kit.colliders.map((c) => [...c.c, ...c.h, ...c.q, c.s, ...(c.moves ? [1] : [])].map((v) => +v.toFixed(4))) };
  }
  index.sets = sets.map((s, n) => { // the light of a placed model: two colours per vertex, in the vertex order of its file
    const chunks: Uint8Array[] = [], parts: Record<number, number[]> = {}; let off = 0; for (const { node, count, sample } of s.parts) { const at = [count]; for (const src of [sa, sb]) { const o = new Uint8Array(count * 4); for (let v = 0; v < count; v++) light(o, v * 4, src, sample[v] * 4); const e = MeshoptEncoder.encodeGltfBuffer(o, count, 4, 'ATTRIBUTES'); at.push(off, e.byteLength); off += e.byteLength; chunks.push(e); } parts[node] = at; }
    const file = `set_${n}.bin`; writeFileSync(resolve(OUT, file), Buffer.concat(chunks)); lit += off; return { name: s.name, rooms: SET_MODELS[s.name].rooms ?? [s.room], m: s.m.map((v) => +v.toFixed(6)), file, parts };
  });
  { const things: Uint8Array[] = []; let end = 0; index.loose = Object.fromEntries(LOOSE.map((name) => { const k = new Kit(); k.part(name, { c: false }); return [name, join(k).map((f) => { const e = encodeFurniture(f, () => {}, end); end = e.from; things.push(...e.parts); return e.head; })]; })); writeFileSync(resolve(OUT, 'loose.bin'), Buffer.concat(things)); }
  const p = buildProps(), pm = encodeMesh(p.kit, null, null, p.ranges); writeFileSync(resolve(OUT, 'props.bin'), pm.bytes); index.props = pm.head;
  index.pickups = Object.fromEntries(PICKUPS.map((q) => { const r = rooms.find((x) => x.id === q.room)!, y = Math.max(...[[0, 0], [.035, 0], [-.035, 0], [0, .035], [0, -.035]].map(([a, b]) => drop(r, q.at[0] + a, q.at[1], q.at[2] + b))); // a lid may have gaps between its planks
    return [q.id, Number.isFinite(y) ? +y.toFixed(3) : q.at[1]]; }));
  writeFileSync(resolve(OUT, 'house.json'), JSON.stringify(index)); const size = (f: string) => existsSync(resolve(OUT, f)) ? statSync(resolve(OUT, f)).size : 0;
  console.log(`house: ${rooms.reduce((n, r) => n + r.kit.T.length, 0)} triangles and ${rooms.reduce((n, r) => n + r.furniture.reduce((m, f) => m + f.I.length / 3, 0), 0)} of furniture, rooms ${(total / 1048576).toFixed(1)} MB, furniture ${(stuff / 1048576).toFixed(1)} MB, ${sets.length} models with ${(lit / 1048576).toFixed(1)} MB of light, light ${((rooms.reduce((n, r) => n + size(`${r.id}_light.ktx2`), 0) + size('reflections.ktx2')) / 1048576).toFixed(1)} MB, props ${(pm.bytes.byteLength / 1048576).toFixed(2)} MB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
if (isMainThread && process.argv[1]?.endsWith('build-house.ts')) { const pool = new Pool(import.meta.url, 8); await buildHouse(pool, process.argv.includes('--no-bake') ? 'none' : process.argv.includes('--quick') ? 'quick' : 'full'); await pool.close(); }
