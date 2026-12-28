// Modelling kit for the house. Big flat faces get a lightmap chart, small ones are lit per vertex, and thin relief on a
// wall (mouldings, panels) borrows the light of the wall behind it. Everything is emitted in world metres.
import { Matrix4, Vector3, Euler, Quaternion } from 'three';
import { LAYER, soundOf, tileSize, type Layer } from '../src/data/materials.ts';
import { ATLAS, ATLAS_SIZE, type Decal } from '../src/data/atlas.ts';
import { SET_MODELS } from '../src/data/models.ts';
import type { Verts } from './mesh.ts';
import { has } from './sets.ts';
import { block, solids, type Block } from './stock.ts';

export type P3 = [number, number, number];
export interface Chart { o: Vector3; u: Vector3; v: Vector3; n: Vector3; U: number; V: number; d: number; x: number; y: number; w: number; h: number }
export interface Opt {
  /** tint, multiplies the texture (1 = as is) */ t?: P3; /** bevel in metres */ b?: number; /** make a collider */ c?: boolean;
  ry?: number; rx?: number; rz?: number; /** emission: 1 gaslight, 2 sky, 3 always, 4 hot iron */ e?: number; /** wetness 0..1 */ wet?: number;
  /** never split off a lightmap chart */ v?: boolean; seg?: number; caps?: boolean; /** uv offset */ uv?: [number, number]; /** uv scale */ k?: [number, number]; /** faces to skip: x X y Y z Z (small = minus) */ skip?: string; two?: boolean; turn?: boolean;
}
export interface Collider { c: P3; h: P3; q: [number, number, number, number]; s: number; /** part of the lift cabin */ moves?: true }
export const SOUNDS = ['stone', 'wood', 'metal', 'soft', 'glass', 'flesh', 'soil'];
const GRAIN = new Set<Layer>(['mahogany', 'boards']);
export const Tri = { Baked: 0, Relief: 1, BakeOnly: 2, /** drawn as a mesh of its own, see `island` */ Cover: 3 } as const;
export type Tri = (typeof Tri)[keyof typeof Tri];

let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const reseed = (s: number) => { seed = s % 2147483646 + 1; }; export const rand = (a = 0, b = 1) => a + rnd() * (b - a);
export const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

export class Kit {
  P: number[] = []; N: number[] = []; UV: number[] = []; C: number[] = []; D: number[] = []; S: number[] = []; Q: number[] = []; // S: where a vertex samples light, Q: chart index and position in it
  I: number[] = []; T: Tri[] = []; charts: Chart[] = []; colliders: Collider[] = []; placed: { name: string; m: number[] }[] = []; parts: { name: string; m: number[] }[] = []; m = new Matrix4();
  relief: Chart | null = null; bakeOnly = false; cover = false; plain = false; /** pieces too small to have a light of their own take the light of this point, facing this way */ from: { p: Vector3; n: Vector3 } | null = null; L = new Map<number, P3>();
  private stack: Matrix4[] = []; private a = new Vector3(); private b = new Vector3(); private nm = new Vector3();

  at(x: number, y: number, z: number, ry: number, fn: () => void, sx = 1, rx = 0, rz = 0) { this.stack.push(this.m.clone()); this.m.multiply(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(sx, 1, 1))); fn(); this.m = this.stack.pop()!; }
  on(chart: Chart | null, fn: () => void) { const r = this.relief; this.relief = chart; fn(); this.relief = r; }

  vert(p: Vector3, n: Vector3, u: number, v: number, layer: Layer, o: Opt, sample?: Vector3, chart?: Chart): number {
    const i = this.P.length / 3, w = this.a.copy(p).applyMatrix4(this.m), nn = this.nm.copy(n).transformDirection(this.m), t = o.t ?? [1, 1, 1];
    this.P.push(w.x, w.y, w.z); this.N.push(nn.x, nn.y, nn.z); const s = tileSize(layer); this.UV.push((u * (o.k?.[0] ?? 1) + (o.uv?.[0] ?? 0)) / s, (v * (o.k?.[1] ?? 1) + (o.uv?.[1] ?? 0)) / s);
    this.C.push(t[0], t[1], t[2], o.wet ?? 0); this.D.push(LAYER[layer], o.e ?? 0);
    const c = chart ?? this.relief;
    if (c) { const d = this.b.copy(w).sub(c.o); this.Q.push(this.charts.indexOf(c), Math.min(1, Math.max(0, d.dot(c.u) / c.U)), Math.min(1, Math.max(0, d.dot(c.v) / c.V))); this.S.push(0, 0, 0); }
    else if (this.from) { const { p: q, n: up } = this.from, l = new Vector3().copy(nn).multiplyScalar(.55).add(up).normalize(); this.Q.push(-1, 0, 0); this.S.push(q.x, q.y, q.z); this.L.set(i, [l.x, l.y, l.z]); }
    else { const q = this.b.copy(sample ?? p).applyMatrix4(this.m).addScaledVector(nn, .012); this.Q.push(-1, 0, 0); this.S.push(q.x, q.y, q.z); }
    return i;
  }
  tri(a: number, b: number, c: number) { if (this.m.determinant() < 0) this.I.push(a, c, b); else this.I.push(a, b, c); this.T.push(this.bakeOnly ? Tri.BakeOnly : this.cover ? Tri.Cover : this.relief ? Tri.Relief : Tri.Baked); }
  chart(o: Vector3, u: Vector3, v: Vector3, U: number, V: number, d = 1): Chart { const O = o.clone().applyMatrix4(this.m), x = u.clone().transformDirection(this.m), y = v.clone().transformDirection(this.m), c: Chart = { o: O, u: x, v: y, n: x.clone().cross(y).normalize(), U, V, d, x: 0, y: 0, w: 0, h: 0 }; this.charts.push(c); return c; }

  /** Flat rectangle from o along u and v (metres). */
  rect(o: Vector3, u: Vector3, v: Vector3, U: number, V: number, layer: Layer, opt: Opt = {}, chart?: Chart, uvAt: [number, number] = [0, 0]) {
    const n = new Vector3().crossVectors(u, v).normalize(), flip = (this.m.determinant() < 0);
    if (!chart && !this.relief && !this.plain && !opt.v && U * V >= .3 && Math.min(U, V) > .12 && !flip) chart = this.chart(o, u, v, U, V, U * V > 3 ? 1 : .8);
    const nu = chart || this.relief ? 1 : Math.max(1, Math.ceil(U / .55)), nv = chart || this.relief ? 1 : Math.max(1, Math.ceil(V / .55)), base = this.P.length / 3, mid = new Vector3().copy(o).addScaledVector(u, U / 2).addScaledVector(v, V / 2), swap = opt.turn ?? (GRAIN.has(layer) && U > V);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = i / nu * U, b = j / nv * V, p = new Vector3().copy(o).addScaledVector(u, a).addScaledVector(v, b); this.vert(p, n, swap ? b + uvAt[1] : a + uvAt[0], swap ? a + uvAt[0] : b + uvAt[1], layer, opt, p.clone().lerp(mid, .14), chart); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; this.tri(a, a + 1, a + nu + 2); this.tri(a, a + nu + 2, a + nu + 1); }
  }
  quad(a: P3, b: P3, c: P3, d: P3, layer: Layer, opt: Opt = {}) { // free quad, vertex lit
    const [A, B, C, D] = [a, b, c, d].map((p) => new Vector3(...p)), n = new Vector3().crossVectors(B.clone().sub(A), D.clone().sub(A)).normalize(), mid = A.clone().add(B).add(C).add(D).multiplyScalar(.25), U = A.distanceTo(B), V = A.distanceTo(D);
    const i = [[A, 0, 0], [B, U, 0], [C, U, V], [D, 0, V]].map(([p, u, v]) => this.vert(p as Vector3, n, u as number, v as number, layer, opt, (p as Vector3).clone().lerp(mid, .14))); this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]);
  }

  /** A finished model from Assets/ with its colliders. While the file does not exist, plain boxes of the same size stand there. */
  model(name: string) { if (has(name)) this.placed.push({ name, m: this.m.toArray() }); for (const [x0, y0, z0, x1, y1, z1, s] of SET_MODELS[name].solids) { const b = [(x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0] as const; if (has(name)) { this.solid(...b, s); if (name === 'voicelift') this.colliders.at(-1)!.moves = true; } else this.box(...b, 'boards', { c: true, b: .01 }); } }
  /** A part of the furniture kits with its colliders. `s` scales it, `c: false` lets people walk through it. */
  part(name: string, o: { s?: number; c?: boolean } = {}) { const s = o.s ?? 1; this.parts.push({ name, m: this.m.clone().scale(new Vector3(s, s, s)).toArray() }); if (o.c !== false) for (const [x0, y0, z0, x1, y1, z1, sound] of solids(name)) this.solid((x0 + x1) / 2 * s, y0 * s, (z0 + z1) / 2 * s, (x1 - x0) * s, (y1 - y0) * s, (z1 - z0) * s, sound); }
  /** A piece of the building kit. `map` may move and stretch its points. */
  cast(b: string | Block, map?: (p: Vector3, n: Vector3) => void, o: Opt & { only?: Layer[] } = {}) {
    const p = new Vector3(), n = new Vector3(); for (const [layer, v] of typeof b === 'string' ? block(b) : b) { if (o.only && !o.only.includes(layer)) continue; if (!map) { this.mesh(v, layer, o); continue; }
      const w: Verts = { p: v.p.slice(), n: v.n.slice(), uv: v.uv, i: v.i }; for (let i = 0; i < w.p.length; i += 3) { p.fromArray(w.p, i); n.fromArray(w.n, i); map(p, n); p.toArray(w.p, i); n.normalize().toArray(w.n, i); } this.mesh(w, layer, o); }
  }
  /** Triangles that bring their own texture coordinates, lit per vertex. */
  mesh(v: Verts, layer: Layer, o: Opt = {}) {
    const b = this.P.length / 3, s = tileSize(layer), p = new Vector3(), n = new Vector3(); for (let i = 0; i < v.p.length / 3; i++) this.vert(p.fromArray(v.p, i * 3), n.fromArray(v.n, i * 3), v.uv[i * 2] * s, -v.uv[i * 2 + 1] * s /* the pictures stand upside down in the texture array */, layer, o);
    for (let t = 0; t < v.i.length; t += 3) this.tri(b + v.i[t], b + v.i[t + 1], b + v.i[t + 2]);
  }

  /** Picture from the atlas on a small upright card: centre x y z, facing local +z. */
  decal(name: Decal, x: number, y: number, z: number, w: number, h: number, o: Opt = {}) {
    const [ax, ay, aw, ah] = ATLAS[name], S = ATLAS_SIZE, go = () => { const n = new Vector3(0, 0, 1), i = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.vert(new Vector3(a * w / 2, b * h / 2, 0), n, (ax + aw * (a + 1) / 2) / S, (ay + ah * (1 - b) / 2) / S, 'decal', o)); this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]); };
    this.at(x, y, z, o.ry ?? 0, go, 1, o.rx ?? 0, o.rz ?? 0);
  }

  /** Box with softened edges. x and z are the middle, y is the bottom. */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, layer: Layer, o: Opt = {}) {
    const turn = o.rx || o.ry || o.rz, go = () => {
      const cx = turn ? 0 : x, cy = turn ? 0 : y + sy / 2, cz = turn ? 0 : z, h = [sx / 2, sy / 2, sz / 2], small = Math.min(sx, sy, sz), b = this.relief ? Math.min(o.b ?? 0, small * .4) : Math.min(o.b ?? Math.min(.006, small * .14), small * .4), uv: [number, number] = o.uv ?? [rnd() * 3, rnd() * 3], opt = { ...o, uv }, C = new Vector3(cx, cy, cz);
      const F: [string, number, number][] = [['X', 0, 1], ['x', 0, -1], ['Y', 1, 1], ['y', 1, -1], ['Z', 2, 1], ['z', 2, -1]], ax = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
      const frame = (a: number, s: number): [number, number] => { let u = (a + 1) % 3, v = (a + 2) % 3; if (a === 0) { u = 2; v = 1; } else if (a === 1) { u = 0; v = 2; } else { u = 0; v = 1; } void s; return [u, v]; };
      for (const [key, a, s] of F) {
        if (o.skip?.includes(key)) continue;
        const [ui, vi] = frame(a, s), n = ax[a].clone().multiplyScalar(s), U = ax[ui].clone(), V = ax[vi].clone(); if (new Vector3().crossVectors(U, V).dot(n) < 0) U.negate();
        const hu = h[ui] - b, hv = h[vi] - b, org = C.clone().addScaledVector(n, h[a]).addScaledVector(U, -hu).addScaledVector(V, -hv);
        this.rect(org, U, V, hu * 2, hv * 2, layer, opt);
        if (b > .0008) for (const [e, L, w, k] of [[U, V, hu, hv], [V, U, hv, hu]] as [Vector3, Vector3, number, number][]) { // half of every edge strip, shared with the neighbour face
          for (const sg of [-1, 1]) { const nb = e.clone().multiplyScalar(sg), p0 = C.clone().addScaledVector(n, h[a]).addScaledVector(nb, w).addScaledVector(L, -k), p1 = p0.clone().addScaledVector(L, k * 2), m = b * .5, mv = nb.clone().multiplyScalar(m).addScaledVector(n, -m), nm = n.clone().add(nb).normalize(), uu = e === U ? [hu + sg * hu, 0] : [0, hv + sg * hv], du = e === U ? [sg * m, 0] : [0, sg * m], end = e === U ? [0, k * 2] : [k * 2, 0];
            const i = [this.vert(p0, n, uu[0], uu[1], layer, opt), this.vert(p1, n, uu[0] + end[0], uu[1] + end[1], layer, opt), this.vert(p1.clone().add(mv), nm, uu[0] + end[0] + du[0], uu[1] + end[1] + du[1], layer, opt), this.vert(p0.clone().add(mv), nm, uu[0] + du[0], uu[1] + du[1], layer, opt)];
            if (new Vector3().crossVectors(L, nb).dot(n) > 0) { this.tri(i[0], i[2], i[1]); this.tri(i[0], i[3], i[2]); } else { this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]); } }
        }
      }
      if (o.c) this.solid(cx, cy - sy / 2, cz, sx, sy, sz, SOUNDS.indexOf(soundOf(layer)));
    };
    if (turn) this.at(x, y + sy / 2, z, o.ry ?? 0, go, 1, o.rx ?? 0, o.rz ?? 0); else go();
  }
  solid(x: number, y: number, z: number, sx: number, sy: number, sz: number, s = 0) { const p = new Vector3(), q = new Quaternion(), k = new Vector3(); this.m.decompose(p, q, k); const c = new Vector3(x, y + sy / 2, z).applyMatrix4(this.m); this.colliders.push({ c: [c.x, c.y, c.z], h: [sx / 2, sy / 2, sz / 2], q: [q.x, q.y, q.z, q.w], s }); }

  /** Turned shape: profile is [radius, height] from bottom to top. */
  lathe(x: number, y: number, z: number, prof: [number, number][], layer: Layer, o: Opt = {}) {
    const seg = o.seg ?? 12, rows: { r: number; y: number; nr: number; ny: number; l: number }[] = []; let l = 0;
    for (let k = 0; k < prof.length - 1; k++) { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], d = Math.hypot(r1 - r0, y1 - y0) || 1e-6, nr = (y1 - y0) / d, ny = -(r1 - r0) / d, prev = rows.at(-1); if (prev && prev.nr * nr + prev.ny * ny > .6) { prev.nr += nr; prev.ny += ny; const q = Math.hypot(prev.nr, prev.ny); prev.nr /= q; prev.ny /= q; } else rows.push({ r: r0, y: y0, nr, ny, l }); l += d; rows.push({ r: r1, y: y1, nr, ny, l }); }
    const base = this.P.length / 3, rm = Math.max(...prof.map((p) => p[0])), uvo: Opt = { ...o, uv: o.uv ?? [rnd() * 3, rnd() * 3] };
    for (const q of rows) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.vert(new Vector3(x + c * q.r, y + q.y, z - s * q.r), new Vector3(c * q.nr, q.ny, -s * q.nr), i / seg * Math.PI * 2 * rm, q.l, layer, uvo); }
    for (let k = 0; k < rows.length - 1; k++) { if (rows[k].l === rows[k + 1].l) continue; for (let i = 0; i < seg; i++) { const a = base + k * (seg + 1) + i, b = a + seg + 1; this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b); } }
  }
  cyl(a: P3, b: P3, r0: number, r1: number, layer: Layer, o: Opt = {}) { this.tube([a, b], r0, layer, { ...o, caps: o.caps ?? true }, r1); }
  /** Pipe through the given points. Corners are rounded by subdividing beforehand with `bend`. */
  tube(pts: P3[], r: number, layer: Layer, o: Opt = {}, r1 = r) {
    const seg = o.seg ?? 8, V = pts.map((p) => new Vector3(...p)), base = this.P.length / 3, up = new Vector3(), side = new Vector3(), uvo: Opt = { ...o, uv: o.uv ?? [rnd() * 3, rnd() * 3] }; let l = 0; const dirs: Vector3[] = [];
    for (let k = 0; k < V.length; k++) {
      const d = new Vector3().copy(V[Math.min(k + 1, V.length - 1)]).sub(V[Math.max(k - 1, 0)]).normalize(); dirs.push(d); if (k === 0) { up.set(0, 1, 0); if (Math.abs(d.y) > .9) up.set(1, 0, 0); } side.crossVectors(up, d).normalize(); up.crossVectors(d, side).normalize(); if (k) l += V[k].distanceTo(V[k - 1]); const R = r + (r1 - r) * (k / (V.length - 1));
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, n = new Vector3().addScaledVector(side, Math.cos(a)).addScaledVector(up, Math.sin(a)); this.vert(V[k].clone().addScaledVector(n, R), n, i / seg * Math.PI * 2 * r, l, layer, uvo); }
    }
    for (let k = 0; k < V.length - 1; k++) for (let i = 0; i < seg; i++) { const a = base + k * (seg + 1) + i, b = a + seg + 1; this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b); }
    if (o.caps) for (const k of [0, V.length - 1]) { const d = dirs[k].clone().multiplyScalar(k ? 1 : -1), R = k ? r1 : r; if (R < .002) continue; const s = new Vector3().crossVectors(Math.abs(d.y) > .9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), d).normalize(), t = new Vector3().crossVectors(d, s), c = this.vert(V[k], d, 0, 0, layer, uvo), f = c + 1; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; this.vert(V[k].clone().addScaledVector(s, Math.cos(a) * R).addScaledVector(t, Math.sin(a) * R), d, Math.cos(a) * R, Math.sin(a) * R, layer, uvo); } for (let i = 0; i < seg; i++) this.tri(c, f + i, f + i + 1); }
  }
  ball(x: number, y: number, z: number, r: number, layer: Layer, o: Opt = {}, sy = 1) { const n = o.seg ?? 12, k = Math.max(4, n >> 1), p: [number, number][] = []; for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + i / k * Math.PI; p.push([Math.max(1e-4, Math.cos(a) * r), Math.sin(a) * r * sy]); } this.lathe(x, y, z, p, layer, o); }
  /** Straight moulding from a to b. The profile is [out, up] and `out` is the direction away from the wall. */
  mould(a: P3, b: P3, out: P3, prof: [number, number][], layer: Layer, o: Opt = {}) {
    const A = new Vector3(...a), B = new Vector3(...b), O = new Vector3(...out), Y = new Vector3(0, 1, 0), d = B.clone().sub(A), L = d.length(); if (L < .01) return; d.normalize(); const side = new Vector3().crossVectors(d, Y).dot(O) > 0; let l = 0; const uvo: Opt = { ...o, uv: [rnd() * 3, rnd() * 3] };
    for (let k = 0; k < prof.length - 1; k++) { const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], q = Math.hypot(o1 - o0, y1 - y0), n = new Vector3().addScaledVector(O, (y1 - y0) / q).addScaledVector(Y, -(o1 - o0) / q), nu = this.relief ? 1 : Math.ceil(L / .6); const base = this.P.length / 3;
      for (let i = 0; i <= nu; i++) for (const [oo, yy, w] of [[o0, y0, l], [o1, y1, l + q]]) this.vert(A.clone().addScaledVector(d, i / nu * L).addScaledVector(O, oo).addScaledVector(Y, yy), n, w, i / nu * L, layer, uvo);
      for (let i = 0; i < nu; i++) { const s = base + i * 2; if (side) { this.tri(s, s + 2, s + 3); this.tri(s, s + 3, s + 1); } else { this.tri(s, s + 3, s + 2); this.tri(s, s + 1, s + 3); } } l += q; }
  }
  /** Curved sheet: fn maps u and v in 0..1 to a point. */
  sheet(nu: number, nv: number, fn: (u: number, v: number) => P3, U: number, V: number, layer: Layer, o: Opt = {}) {
    const p = (u: number, v: number) => new Vector3(...fn(u, v)), e = 1e-3; for (const s of o.two ? [1, -1] : [1]) { const base = this.P.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, c = p(u, v), a = p(Math.min(1, u + e), v).sub(p(Math.max(0, u - e), v)), b = p(u, Math.min(1, v + e)).sub(p(u, Math.max(0, v - e))), n = a.cross(b).normalize().multiplyScalar(s); if (!Number.isFinite(n.x) || n.lengthSq() < .5) n.set(0, s, 0); this.vert(c, n, u * U, v * V, layer, o); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; if (s > 0) { this.tri(a, a + 1, b + 1); this.tri(a, b + 1, b); } else { this.tri(a, b + 1, a + 1); this.tri(a, b, b + 1); } } }
  }
}
/** Rounds the corners of a polyline. */
export function bend(pts: P3[], r: number, n = 4): P3[] { const out: P3[] = [pts[0]]; for (let k = 1; k < pts.length - 1; k++) { const a = new Vector3(...pts[k - 1]), b = new Vector3(...pts[k]), c = new Vector3(...pts[k + 1]), p = b.clone().add(a.clone().sub(b).setLength(Math.min(r, a.distanceTo(b) * .49))), q = b.clone().add(c.clone().sub(b).setLength(Math.min(r, c.distanceTo(b) * .49))); for (let i = 0; i <= n; i++) { const t = i / n, x = p.clone().lerp(b, t).lerp(b.clone().lerp(q, t), t); out.push([x.x, x.y, x.z]); } } out.push(pts.at(-1)!); return out; }
/** Places all charts of a room in one square lightmap, shrinking the density until they fit. */
export function pack(charts: Chart[], density: number, max = 1024): number {
  const PAD = 2; for (let d = density; ; d *= .94) for (const size of [256, 512, 1024, 2048].filter((s) => s <= max)) {
    for (const c of charts) { c.w = Math.max(3, Math.ceil(c.U * d * c.d)); c.h = Math.max(3, Math.ceil(c.V * d * c.d)); }
    const s = [...charts].sort((a, b) => b.h - a.h); let x = 0, y = 0, row = 0, ok = true;
    for (const c of s) { const w = c.w + PAD * 2, h = c.h + PAD * 2; if (w > size) { ok = false; break; } if (x + w > size) { x = 0; y += row; row = 0; } if (y + h > size) { ok = false; break; } c.x = x + PAD; c.y = y + PAD; x += w; row = Math.max(row, h); }
    if (ok) return size;
  }
}
