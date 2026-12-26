// Walls, floors, ceilings and joinery of a room, cut around the doors and windows listed in src/data/house.ts.
import { Vector3 } from 'three';
import { bend, Kit, type Chart, type Opt, type P3 } from './kit.ts';
import type { Layer } from '../src/data/materials.ts';
import { DOORS, ROOM, type Door, type RoomId, type Window } from '../src/data/house.ts';

export type Dir = 'n' | 's' | 'e' | 'w';
export interface Band { to: number; layer: Layer; t?: P3; wet?: number }
export interface Hole { x: number; w: number; y: number; h: number; door?: Door; win?: Window }
export interface Wall { dir: Dir; L: number; H: number; chart: Chart; holes: Hole[]; /** run a builder in the wall's own frame: x along, y up, z into the room */ in: (fn: () => void) => void; /** world x or z to the wall's own x */ a: (world: number) => number }
export interface Look { bands: Band[]; floor: [Layer, P3?, number?] | null; ceil: [Layer, P3?] | null; walls?: Partial<Record<Dir, Band[]>>; skip?: Dir[]; joinery?: Layer; trim?: 'grand' | 'plain' | 'none'; lean?: number; /** x0, z0, x1, z1 left out of the floor */ pit?: [number, number, number, number] }
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

export const CORNICE: [number, number][] = [[0, -.2], [.012, -.2], [.02, -.17], [.05, -.15], [.055, -.125], [.03, -.11], [.09, -.05], [.12, -.045], [.13, -.02], [.13, 0]];
export const SKIRT: [number, number][] = [[.024, 0], [.024, .15], [.016, .165], [.02, .185], [.008, .2], [0, .205]];
export const RAIL: [number, number][] = [[0, -.045], [.014, -.04], [.02, -.015], [.042, -.005], [.045, .015], [.03, .025], [0, .03]];
export const PLAIN: [number, number][] = [[.014, 0], [.014, .11], [0, .125]];

export function shell(k: Kit, id: RoomId, look: Look): Record<Dir, Wall> {
  const [x0, y0, z0, x1, y1, z1] = ROOM[id].box, W = x1 - x0, D = z1 - z0, H = y1 - y0, out = {} as Record<Dir, Wall>, wood = look.joinery ?? 'mahogany';
  const F: Record<Dir, [number, number, number, number, (v: number) => number]> = { n: [x0, z0, 0, W, (v) => v - x0], s: [x1, z1, Math.PI, W, (v) => x1 - v], e: [x1, z0, -Math.PI / 2, D, (v) => v - z0], w: [x0, z1, Math.PI / 2, D, (v) => z1 - v] };
  if (look.floor) { const [l, t, wet] = look.floor; const o = new Vector3(x0, y0, z1), up = Z.clone().negate(), c = look.pit && k.chart(o, X, up, W, D), [a, b, d, e] = look.pit ?? [x1, z0, x1, z0];
    for (const [ax, az, bx, bz] of [[x0, z0, a, z1], [a, e, d, z1], [a, z0, d, b], [d, z0, x1, z1]]) if (bx - ax > .01 && bz - az > .01) { k.rect(new Vector3(ax, y0, bz), X, up, bx - ax, bz - az, l, { t, wet }, c, [ax, -bz]); k.solid((ax + bx) / 2, y0 - .3, (az + bz) / 2, bx - ax + (look.pit ? 0 : .3), .3, bz - az + (look.pit ? 0 : .3), floorSound(l)); } }
  if (look.ceil) { const [l, t] = look.ceil; k.rect(new Vector3(x0, y1, z0), X, Z, W, D, l, { t }, undefined, [x0, z0]); k.solid((x0 + x1) / 2, y1, (z0 + z1) / 2, W, .1, D); }
  for (const dir of ['n', 's', 'e', 'w'] as Dir[]) {
    if (look.skip?.includes(dir)) continue;
    const [ox, oz, ry, L, a] = F[dir], holes: Hole[] = [], plane = dir === 'n' ? z0 : dir === 's' ? z1 : dir === 'e' ? x1 : x0;
    for (const d of DOORS) if (d.rooms.includes(id) && (d.along === 'x') === (dir === 'n' || dir === 's') && Math.abs((d.along === 'x' ? d.at[2] : d.at[0]) - plane) < (d.id === 'lift_well' ? .7 : .2) /* the gates of the lift stand back from the wall of the shaft */) holes.push({ x: a(d.along === 'x' ? d.at[0] : d.at[2]), w: d.w, y: d.at[1] - y0, h: d.h, door: d });
    for (const w of ROOM[id].windows) if (w.wall === dir) holes.push({ x: a(w.at), w: w.w, y: w.sill, h: w.h, win: w });
    const run = (fn: () => void) => k.at(ox, y0, oz, ry, fn);
    run(() => {
      const chart = k.chart(new Vector3(), X, Y, L, H), bands = look.walls?.[dir] ?? look.bands, w: Wall = { dir, L, H, chart, holes, in: run, a };
      const cx = cuts([0, L, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])], L), cy = cuts([0, H, ...bands.map((b) => Math.min(H, b.to)), ...holes.flatMap((h) => [h.y, h.y + h.h])], H);
      for (let i = 0; i < cx.length - 1; i++) for (let j = 0; j < cy.length - 1; j++) { const mx = (cx[i] + cx[i + 1]) / 2, my = (cy[j] + cy[j + 1]) / 2; if (holes.some((h) => Math.abs(mx - h.x) < h.w / 2 && my > h.y && my < h.y + h.h)) continue; const b = bands.find((q) => my < q.to) ?? bands.at(-1)!; k.rect(new Vector3(cx[i], cy[j], 0), X, Y, cx[i + 1] - cx[i], cy[j + 1] - cy[j], b.layer, { t: b.t, wet: b.wet }, chart, [cx[i] + ox + oz, cy[j]]); }
      const doors = holes.filter((h) => h.door), dx = cuts([0, L, ...doors.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])], L);
      for (let i = 0; i < dx.length - 1; i++) { const mx = (dx[i] + dx[i + 1]) / 2, w0 = dx[i + 1] - dx[i]; let y = 0; for (const h of doors.filter((q) => Math.abs(mx - q.x) < q.w / 2).sort((p, q) => p.y - q.y)) { if (h.y > y + .01) k.solid(mx, y, -.075, w0, h.y - y, .15); y = h.y + h.h; } if (H > y + .01) k.solid(mx, y, -.075, w0 + (w0 > 1 ? .28 : 0), H - y, .15); }
      for (const h of holes) if (h.door) doorway(k, h, chart, wood, look, id); else if (!h.win!.shutter) window(k, h, chart, wood);
      if (look.trim !== 'none') k.on(chart, () => {
        for (const [a0, a1] of gaps(L, holes.filter((h) => h.y < .1), .11)) k.mould([a0, 0, 0], [a1, 0, 0], [0, 0, 1], look.trim === 'grand' ? SKIRT : PLAIN, wood);
        if (look.trim === 'grand') k.mould([0, H, 0], [L, H, 0], [0, 0, 1], CORNICE, 'plaster_pale', { t: [.82, .8, .74] });
      });
      out[dir] = w;
    });
  }
  return out;
}
const floorSound = (l: Layer) => l === 'boards' || l === 'parquet' || l === 'mahogany' ? 1 : l === 'carpet' ? 3 : l === 'iron' ? 2 : l === 'soil' ? 6 : 0;
const cuts = (v: number[], max: number) => { const s = v.map((x) => Math.min(max, Math.max(0, x))).sort((a, b) => a - b), o: number[] = []; for (const x of s) if (!o.length || x - o.at(-1)! > .004) o.push(x); return o; };
/** Parts of 0..L that no hole touches. */
export function gaps(L: number, holes: Hole[], pad: number): [number, number][] { const o: [number, number][] = []; let x = 0; for (const h of [...holes].sort((a, b) => a.x - b.x)) { const a = h.x - h.w / 2 - pad; if (a - x > .05) o.push([x, a]); x = Math.max(x, h.x + h.w / 2 + pad); } if (L - x > .05) o.push([x, L]); return o; }

function doorway(k: Kit, h: Hole, chart: Chart, wood: Layer, look: Look, id: RoomId) {
  const { x, w, y, h: H } = h, d = h.door!, big = d.id === 'main_stairs', machine = d.kind === 'cage' || d.kind === 'shutter' || d.kind === 'iron' || d.kind === 'barred', stone = d.kind === 'open' && !big || id === 'cellar', j: Layer = big ? 'mahogany' : machine ? 'iron' : stone ? 'blocks' : wood, o: Opt = { v: true, t: machine ? [1.3, 1.25, 1.15] : undefined };
  const e = .15, L = x - w / 2, R = x + w / 2; // each room builds its half of the opening
  k.plain = true;
  k.rect(new Vector3(L, y, 0), Z.clone().negate(), Y, e, H, j, o); k.rect(new Vector3(R, y, -e), Z, Y, e, H, j, o); k.rect(new Vector3(L, y + H, -e), X, Z, w, e, j, o);
  k.rect(new Vector3(L, y, 0), X, Z.clone().negate(), w, e, big ? 'carpet' : stone || machine ? 'flagstone' : 'mahogany', { v: true }); k.plain = false; k.solid(x, y - .3, -.075, w, .3, .15, stone || machine ? 0 : 1);
  if (d.kind === 'open' && !big) { if (id !== 'cellar') return; }
  k.on(chart, () => k.at(x, y, 0, 0, () => {
    const s = w / 2;
    if (stone) { for (const m of [-1, 1]) for (let i = 0; i < 5; i++) k.box(m * (s + (i % 2 ? .13 : .18)), i * H / 5 + .004, .02, i % 2 ? .26 : .36, H / 5 - .008, .05, 'blocks', { b: .012, uv: [i * .7, m * .4] }); k.box(0, H, .03, w + .5, .34, .07, 'blocks', { b: .015 }); return; }
    const a = machine ? .1 : .13;
    for (const m of [-1, 1]) { k.box(m * (s + a / 2), 0, .014, a, H + a, .028, j, { b: .005, ...o }); if (!machine) { k.box(m * (s + a - .012), 0, .024, .024, H + a, .048, j, { b: .006 }); k.box(m * (s + .012), 0, .02, .016, H, .04, j, { b: .005 }); k.box(m * (s + a / 2), 0, .022, a + .02, .24, .044, j, { b: .006 }); } else for (let i = 0; i < Math.floor(H / .26); i++) k.ball(m * (s + a / 2), .13 + i * .26, .029, .011, 'iron', { seg: 6 }, .6); }
    k.box(0, H, .016, w + a * 2, a, .032, j, { b: .005, ...o }); if (!machine) { k.box(0, H + a - .012, .026, w + a * 2 + .02, .026, .052, j, { b: .006 }); if (look.trim === 'grand') { k.box(0, H + a + .014, .02, w + a * 2 - .06, .14, .04, j, { b: .004 }); k.mould([-(s + a + .03), H + a + .22, 0], [s + a + .03, H + a + .22, 0], [0, 0, 1], CORNICE.map(([p, q]) => [p * .7, q * .38]), j); } }
  }), );
}

export function window(k: Kit, h: Hole, chart: Chart, wood: Layer) {
  const { x, w, y, h: H } = h, L = x - w / 2, e = .3;
  k.plain = true; k.rect(new Vector3(L, y, 0), Z.clone().negate(), Y, e, H, wood); k.rect(new Vector3(L + w, y, -e), Z, Y, e, H, wood); k.rect(new Vector3(L, y + H, -e), X, Z, w, e, wood); k.rect(new Vector3(L, y, 0), X, Z.clone().negate(), w, e, wood); k.plain = false; k.solid(x, y, -.2, w, H, .06, 4);
  k.on(chart, () => k.at(x, y, 0, 0, () => { const s = w / 2; for (const m of [-1, 1]) { k.box(m * (s + .055), -.06, .014, .11, H + .17, .028, wood, { b: .005 }); k.box(m * (s + .1), -.06, .022, .022, H + .17, .044, wood, { b: .005 }); } k.box(0, H, .016, w + .22, .11, .032, wood, { b: .005 }); k.box(0, -.045, .05, w + .3, .045, .1, wood, { b: .012 }); k.box(0, -.16, .012, w + .2, .11, .024, wood, { b: .006 }); }));
  k.at(x, y, -.24, 0, () => {
    const n = w > 1.4 ? 3 : 2, r = Math.max(2, Math.round(H / .62)), t: Opt = { v: true, b: .004 };
    for (const m of [-1, 1]) k.box(m * (w / 2 - .025), 0, 0, .05, H, .05, wood, t); for (const v of [0, H / 2 - .03, H - .05]) k.box(0, v, 0, w - .1, v ? .06 : .05, .055, wood, t);
    for (let i = 1; i < n; i++) k.box(-w / 2 + w * i / n, .05, 0, .022, H - .1, .032, wood, t); for (let i = 1; i < r; i++) if (Math.abs(i / r - .5) > .05) k.box(0, H * i / r - .011, 0, w - .1, .022, .032, wood, t);
    k.quad([-w / 2, 0, -.012], [w / 2, 0, -.012], [w / 2, H, -.012], [-w / 2, H, -.012], 'enamel', { e: 2, k: [1, 1] });
  });
}
/** Wainscot: framed panels between two heights, left out where the wall is open. */
export function panels(k: Kit, w: Wall, y0: number, y1: number, step: number, layer: Layer = 'mahogany', o: Opt = {}, rail = true) {
  w.in(() => k.on(w.chart, () => { for (const [a, b] of gaps(w.L, w.holes.filter((h) => h.y < y1 && h.y + h.h > y0 + .1), .13)) { const n = Math.max(1, Math.round((b - a) / step)), s = (b - a) / n; if (rail) k.mould([a, y1, 0], [b, y1, 0], [0, 0, 1], RAIL, layer, o); if (b - a < .2) continue; k.box((a + b) / 2, y0, .006, b - a, .07, .012, layer, { b: .002, ...o }); k.box((a + b) / 2, y1 - .11, .006, b - a, .07, .012, layer, { b: .002, ...o });
    for (let i = 0; i <= n; i++) k.box(Math.min(b - .035, Math.max(a + .035, a + i * s)), y0, .006, .07, y1 - y0 - .04, .012, layer, { b: .002, ...o }); for (let i = 0; i < n; i++) { const c = a + (i + .5) * s, pw = s - .15, ph = y1 - y0 - .26; if (pw > .1 && ph > .1) k.box(c, y0 + .11, .003, pw, ph, .014, layer, { b: .007, ...o }); } } }));
}
export function rail(k: Kit, w: Wall, y: number, layer: Layer = 'mahogany', prof = RAIL, o: Opt = {}) { w.in(() => k.on(w.chart, () => { for (const [a, b] of gaps(w.L, w.holes.filter((h) => h.y < y && h.y + h.h > y - .1), .13)) k.mould([a, y, 0], [b, y, 0], [0, 0, 1], prof, layer, o); })); }
/** Ceiling beams between two walls. */
export function beams(k: Kit, id: RoomId, along: 'x' | 'z', n: number, w = .16, h = .18, layer: Layer = 'mahogany', o: Opt = {}) { const [x0, , z0, x1, y1, z1] = ROOM[id].box; for (let i = 0; i < n; i++) { const t = (i + 1) / (n + 1); if (along === 'x') k.box((x0 + x1) / 2, y1 - h, z0 + (z1 - z0) * t, x1 - x0, h, w, layer, { skip: 'YxX', b: .008, ...o }); else k.box(x0 + (x1 - x0) * t, y1 - h, (z0 + z1) / 2, w, h, z1 - z0, layer, { skip: 'YzZ', b: .008, ...o }); } }

/** Straight flight climbing towards local -z from (0, 0, 0). */
export function stairs(k: Kit, n: number, rise: number, run: number, w: number, layer: Layer, o: Opt & { runner?: Layer; nose?: number } = {}) {
  const nose = o.nose ?? .025, R = (n - 1) * run, H = n * rise;
  for (let i = 0; i < n; i++) {
    const y = i * rise, z = -i * run; k.plain = true;
    k.rect(new Vector3(-w / 2, y, z), X, Y, w, rise - (i < n - 1 ? .03 : 0), layer, { ...o, uv: [i * .37, i * .61], v: true });
    if (i < n - 1) { k.box(0, y + rise - .03, z - run / 2 + nose / 2, w, .03, run + nose, layer, { ...o, b: .008, uv: [i * .53, i * .29], v: true, skip: 'z' }); if (o.runner) { const rw = w * .62; k.rect(new Vector3(-rw / 2, y + rise + .006, z + nose), X, Z.clone().negate(), rw, run, o.runner, { v: true, uv: [.4, i * .46] }); k.rect(new Vector3(-rw / 2, y, z + .004), X, Y, rw, rise - .03, o.runner, { v: true, uv: [.4, i * .46 + run] }); k.rect(new Vector3(-rw / 2, y + rise - .034, z + nose + .004), X, Y, rw, .04, o.runner, { v: true, uv: [.4, i * .46] }); k.cyl([-rw / 2 - .03, y + rise * .06 + .006, z + .014], [rw / 2 + .03, y + rise * .06 + .006, z + .014], .007, .007, 'brass', { seg: 6 }); } }
    k.plain = false;
  }
  const len = Math.hypot(R, H - rise), a = Math.atan2(H - rise, R); k.at(0, rise + (H - rise) / 2, -R / 2, 0, () => k.solid(0, -.3, 0, w, .3, len + .1, floorSound(o.runner ?? layer)), 1, a); k.at(0, 0, 0, 0, () => k.solid(0, 0, -run * .4, w, rise * .9, run * .8, floorSound(layer)));
}
/** Run of pipe with collars and brackets. */
export function pipe(k: Kit, pts: P3[], r: number, layer: Layer = 'iron', o: Opt & { collar?: number; r0?: number } = {}) {
  const v = o.collar === 0 ? 0 : o.collar ?? 1.4; k.tube(bend(pts, o.r0 ?? r * 2.6), r, layer, { seg: r > .05 ? 12 : 8, ...o });
  if (v) for (let i = 0; i < pts.length - 1; i++) { const a = new Vector3(...pts[i]), b = new Vector3(...pts[i + 1]), L = a.distanceTo(b), d = b.clone().sub(a).normalize(), n = Math.floor(L / v); for (let j = 1; j <= n; j++) { const c = a.clone().addScaledVector(d, L * j / (n + 1)), p = c.clone().addScaledVector(d, -r * .5), q = c.clone().addScaledVector(d, r * .5); k.cyl([p.x, p.y, p.z], [q.x, q.y, q.z], r * 1.35, r * 1.35, layer, { seg: 10, t: o.t }); } }
}
/** Hand wheel facing local +z. */
export function wheel(k: Kit, x: number, y: number, z: number, r: number, layer: Layer = 'iron', o: Opt = {}) { k.at(x, y, z, o.ry ?? 0, () => { const n = 20, ring: P3[] = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; ring.push([Math.cos(a) * r, Math.sin(a) * r, 0]); } const q = { ...o, ry: 0, rx: 0, rz: 0 }; k.tube(ring, r * .11, layer, { ...q, seg: 7 }); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + .3; k.cyl([0, 0, -r * .1], [Math.cos(a) * r, Math.sin(a) * r, 0], r * .07, r * .06, layer, { ...q, seg: 6, caps: false }); } k.cyl([0, 0, -r * .5], [0, 0, r * .12], r * .16, r * .16, layer, { ...q, seg: 8 }); }, 1, o.rx ?? 0, o.rz ?? 0); }
