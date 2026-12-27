// Walls, floors, ceilings and joinery of a room, cut around the doors and windows listed in src/data/house.ts.
import { Vector3 } from 'three';
import { bend, Kit, type Chart, type Opt, type P3 } from './kit.ts';
import type { Layer } from '../src/data/materials.ts';
import { block, raised } from './stock.ts';
import { DOORS, ROOM, type Door, type RoomId, type Window } from '../src/data/house.ts';

export type Dir = 'n' | 's' | 'e' | 'w';
export interface Band { to: number; layer: Layer; t?: P3; wet?: number }
export interface Hole { x: number; w: number; y: number; h: number; door?: Door; win?: Window; bare?: true }
export interface Wall { dir: Dir; L: number; H: number; chart: Chart; holes: Hole[]; /** run a builder in the wall's own frame: x along, y up, z into the room */ in: (fn: () => void) => void; /** world x or z to the wall's own x */ a: (world: number) => number }
export interface Look { bands: Band[]; floor: [Layer, P3?, number?] | null; ceil: [Layer, P3?] | null; walls?: Partial<Record<Dir, Band[]>>; skip?: Dir[]; joinery?: Layer; /** grand: picture rail, frieze and cornice; plain: skirting and a small cornice */ trim?: 'grand' | 'plain' | 'none'; lean?: number; /** x0, z0, x1, z1 left out of the floor */ pit?: [number, number, number, number]; /** openings that are no doors: wall, world x or z of the middle, width, height */ gaps?: [Dir, number, number, number][] }
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

export function shell(k: Kit, id: RoomId, look: Look): Record<Dir, Wall> {
  const [x0, y0, z0, x1, y1, z1] = ROOM[id].box, W = x1 - x0, D = z1 - z0, H = y1 - y0, out = {} as Record<Dir, Wall>, wood = look.joinery ?? 'mahogany';
  const F: Record<Dir, [number, number, number, number, (v: number) => number]> = { n: [x0, z0, 0, W, (v) => v - x0], s: [x1, z1, Math.PI, W, (v) => x1 - v], e: [x1, z0, -Math.PI / 2, D, (v) => v - z0], w: [x0, z1, Math.PI / 2, D, (v) => z1 - v] };
  if (look.floor) { const [l, t, wet] = look.floor; const o = new Vector3(x0, y0, z1), up = Z.clone().negate(), c = look.pit && k.chart(o, X, up, W, D), [a, b, d, e] = look.pit ?? [x1, z0, x1, z0];
    for (const [ax, az, bx, bz] of [[x0, z0, a, z1], [a, e, d, z1], [a, z0, d, b], [d, z0, x1, z1]]) if (bx - ax > .01 && bz - az > .01) { k.rect(new Vector3(ax, y0, bz), X, up, bx - ax, bz - az, l, { t, wet }, c, [ax, -bz]); k.solid((ax + bx) / 2, y0 - .3, (az + bz) / 2, bx - ax + (look.pit ? 0 : .3), .3, bz - az + (look.pit ? 0 : .3), floorSound(l)); } }
  if (look.ceil) { const [l, t] = look.ceil; k.rect(new Vector3(x0, y1, z0), X, Z, W, D, l, { t, k: l === 'plaster_pale' ? [.55, .55] : undefined }, undefined, [x0, z0]); k.solid((x0 + x1) / 2, y1, (z0 + z1) / 2, W, .1, D); }
  for (const dir of ['n', 's', 'e', 'w'] as Dir[]) {
    if (look.skip?.includes(dir)) continue;
    const [ox, oz, ry, L, a] = F[dir], holes: Hole[] = [], plane = dir === 'n' ? z0 : dir === 's' ? z1 : dir === 'e' ? x1 : x0;
    for (const d of DOORS) if (d.rooms.includes(id) && (d.along === 'x') === (dir === 'n' || dir === 's') && Math.abs((d.along === 'x' ? d.at[2] : d.at[0]) - plane) < (d.id === 'lift_well' ? .7 : .2) /* the gates of the lift stand back from the wall of the shaft */) holes.push({ x: a(d.along === 'x' ? d.at[0] : d.at[2]), w: d.w + (d.frame ? .1 : 0), y: d.at[1] - y0, h: (d.top ?? d.h) + (d.frame ? .05 : 0), door: d }); // behind a frame the wall stands back a little
    for (const w of ROOM[id].windows) if (w.wall === dir) holes.push({ x: a(w.at), w: w.w, y: w.sill, h: w.h, win: w }); for (const [d, at, w, h] of look.gaps ?? []) if (d === dir) holes.push({ x: a(at), w, y: 0, h, bare: true });
    const run = (fn: () => void) => k.at(ox, y0, oz, ry, fn);
    run(() => {
      const chart = k.chart(new Vector3(), X, Y, L, H), bands = [...(look.walls?.[dir] ?? look.bands)], w: Wall = { dir, L, H, chart, holes, in: run, a };
      const cx = cuts([0, L, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])], L), cy = cuts([0, H, ...bands.map((b) => Math.min(H, b.to)), ...holes.flatMap((h) => [h.y, h.y + h.h])], H);
      for (let i = 0; i < cx.length - 1; i++) for (let j = 0; j < cy.length - 1; j++) { const mx = (cx[i] + cx[i + 1]) / 2, my = (cy[j] + cy[j + 1]) / 2; if (holes.some((h) => Math.abs(mx - h.x) < h.w / 2 && my > h.y && my < h.y + h.h)) continue; const b = bands.find((q) => my < q.to) ?? bands.at(-1)!; k.rect(new Vector3(cx[i], cy[j], 0), X, Y, cx[i + 1] - cx[i], cy[j + 1] - cy[j], b.layer, { t: b.t, wet: b.wet }, chart, [cx[i] + ox + oz, cy[j]]); }
      const doors = holes.filter((h) => h.door || h.bare), dx = cuts([0, L, ...doors.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])], L);
      for (let i = 0; i < dx.length - 1; i++) { const mx = (dx[i] + dx[i + 1]) / 2, w0 = dx[i + 1] - dx[i]; let y = 0; for (const h of doors.filter((q) => Math.abs(mx - q.x) < q.w / 2).sort((p, q) => p.y - q.y)) { if (h.y > y + .01) k.solid(mx, y, -.075, w0, h.y - y, .15); y = h.y + h.h; } if (H > y + .01) k.solid(mx, y, -.075, w0 + (w0 > 1 ? .28 : 0), H - y, .15); }
      for (const h of holes) if (h.door) doorway(k, h, chart, wood, id); else if (h.win && !h.win.shutter) window(k, h, chart, wood);
      if (look.trim === 'grand') dress(k, w, 'WallGreen_1m', 2.695, 3.2, { y: (y) => y + H - 3.2 }); if (look.trim === 'plain') { dress(k, w, 'WallGreen_1m', 0, .216); dress(k, w, 'WallKitchen_1m', 3.095, 3.2, { y: (y) => y + H - 3.2 }); }
      out[dir] = w;
    });
  }
  return out;
}
const floorSound = (l: Layer) => l === 'boards' || l === 'parquet' || l === 'mahogany' ? 1 : l === 'carpet' ? 3 : l === 'iron' ? 2 : l === 'soil' ? 6 : 0;
const cuts = (v: number[], max: number) => { const s = v.map((x) => Math.min(max, Math.max(0, x))).sort((a, b) => a - b), o: number[] = []; for (const x of s) if (!o.length || x - o.at(-1)! > .004) o.push(x); return o; };
/** Parts of 0..L that no hole touches. */
export function gaps(L: number, holes: Hole[], pad: number): [number, number][] { const o: [number, number][] = []; let x = 0; for (const h of [...holes].sort((a, b) => a.x - b.x)) { const a = h.x - h.w / 2 - pad; if (a - x > .05) o.push([x, a]); x = Math.max(x, h.x + h.w / 2 + pad); } if (L - x > .05) o.push([x, L]); return o; }

function doorway(k: Kit, h: Hole, chart: Chart, wood: Layer, id: RoomId) {
  const { x, w, y, h: H } = h, d = h.door!, big = d.id === 'main_stairs', machine = d.kind === 'cage' || d.kind === 'shutter' || d.kind === 'iron' || d.kind === 'barred', stone = d.kind === 'open' && !big || id === 'cellar', j: Layer = big ? 'mahogany' : machine ? 'iron' : stone ? 'blocks' : wood, o: Opt = { v: true, t: machine ? [1.3, 1.25, 1.15] : undefined };
  const e = .15, L = x - w / 2, R = x + w / 2; // each room builds its half of the opening
  if (d.frame) { k.plain = true; k.rect(new Vector3(L, y, 0), X, Z.clone().negate(), w, e, 'mahogany', { v: true }); k.plain = false; k.solid(x, y - .3, -.075, w, .3, .15, 1); k.at(x, y, 0, 0, () => { k.part(d.frame! + (d.kind === 'front' ? 'In' : ''), { c: false }); if (d.kind === 'front') k.quad([-1, 2.66, -.17], [1, 2.66, -.17], [1, 3.26, -.17], [-1, 3.26, -.17], 'enamel', { e: 2 }); for (const m of [-1, 1]) k.solid(m * (w / 2 - .02), 0, -.055, .08, d.h, .19, 1); }); return; }
  k.plain = true;
  k.rect(new Vector3(L, y, 0), Z.clone().negate(), Y, e, H, j, o); k.rect(new Vector3(R, y, -e), Z, Y, e, H, j, o); k.rect(new Vector3(L, y + H, -e), X, Z, w, e, j, o);
  k.rect(new Vector3(L, y, 0), X, Z.clone().negate(), w, e, big ? 'carpet' : stone || machine ? 'flagstone' : 'mahogany', { v: true }); k.plain = false; k.solid(x, y - .3, -.075, w, .3, .15, stone || machine ? 0 : 1);
  if (d.kind === 'open' && !big && id !== 'cellar' || d.kind === 'bookcase' && id === 'library' || d.kind === 'shutter') return;
  k.on(chart, () => k.at(x, y, 0, 0, () => {
    const s = w / 2;
    if (stone) { for (const m of [-1, 1]) for (let i = 0; i < 5; i++) k.box(m * (s + (i % 2 ? .13 : .18)), i * H / 5 + .004, .02, i % 2 ? .26 : .36, H / 5 - .008, .05, 'blocks', { b: .012, uv: [i * .7, m * .4] }); k.box(0, H, .03, w + .5, .34, .07, 'blocks', { b: .015 }); return; }
    const a = machine ? .1 : .13;
    for (const m of [-1, 1]) { k.box(m * (s + a / 2), 0, .014, a, H + a, .028, j, { b: .005, ...o }); if (!machine) { k.box(m * (s + a - .012), 0, .024, .024, H + a, .048, j, { b: .006 }); k.box(m * (s + .012), 0, .02, .016, H, .04, j, { b: .005 }); k.box(m * (s + a / 2), 0, .022, a + .02, .24, .044, j, { b: .006 }); } else for (let i = 0; i < Math.floor(H / .26); i++) k.ball(m * (s + a / 2), .13 + i * .26, .029, .011, 'iron', { seg: 6 }, .6); }
    k.box(0, H, .016, w + a * 2, a, .032, j, { b: .005, ...o }); if (!machine) { k.box(0, H + a - .012, .026, w + a * 2 + .02, .026, .052, j, { b: .006 }); }
  }), );
}

export function window(k: Kit, h: Hole, chart: Chart, wood: Layer) {
  const { x, w, y, h: H } = h, L = x - w / 2, e = .3, sx = w / 1.16, sy = H / 1.56; // the sash of the kit fills an opening of 1.16 x 1.56 m whose middle is at 1.7 m
  k.plain = true; k.rect(new Vector3(L, y, 0), Z.clone().negate(), Y, e, H, wood); k.rect(new Vector3(L + w, y, -e), Z, Y, e, H, wood); k.rect(new Vector3(L, y + H, -e), X, Z, w, e, wood); k.rect(new Vector3(L, y, 0), X, Z.clone().negate(), w, e, wood); k.plain = false; k.solid(x, y, -.2, w, H, .06, 4); void chart;
  k.at(x, y + H / 2, 0, 0, () => { k.cast('SashWindow', (p, n) => { p.set(p.x * sx, (p.y - 1.7) * sy, p.z); n.set(n.x / sx, n.y / sy, n.z); }); for (const m of [-1, 1]) k.quad([-w / 2, m < 0 ? -H / 2 : 0, m < 0 ? -.076 : -.098], [w / 2, m < 0 ? -H / 2 : 0, m < 0 ? -.076 : -.098], [w / 2, m < 0 ? 0 : H / 2, m < 0 ? -.076 : -.098], [-w / 2, m < 0 ? 0 : H / 2, m < 0 ? -.076 : -.098], 'enamel', { e: 2, k: [1, 1] }); });
}
/** What stands out from a wall piece of the building kit between two of its heights, repeated along a wall and left out where the wall is open. `y` moves its heights. */
export function dress(k: Kit, w: Wall, name: string, lo: number, hi: number, o: { y?: (y: number) => number; half?: boolean; t?: P3; runs?: [number, number][] } = {}) {
  const up = o.y ?? ((v: number) => v), b = raised(name, lo, hi, o.half), all = [...block(name).values()].flatMap((v) => v.p.filter((_, i) => i % 3 === 0)), W = all.reduce((m, v) => Math.max(m, v), 0), unit = o.half ? W : W * 2, top = up(hi), low = up(lo);
  w.in(() => k.on(w.chart, () => { for (const [a, c] of o.runs ?? gaps(w.L, w.holes.filter((h) => h.y < top - .02 && h.y + h.h > low + .02), .11)) { const n = Math.max(1, Math.round((c - a) / unit)), s = (c - a) / n; for (let i = 0; i < n; i++) k.cast(b, (p) => { p.x = a + (i + (p.x + W) / unit) * s; p.y = up(p.y); }, { t: o.t }); } }));
}
/** Panelling with skirting and dado rail, drawn out to the height `top`; lower under windows. */
export function wainscot(k: Kit, w: Wall, top = 1.15, t?: P3) {
  const to = (T: number) => (y: number) => y < .3 ? y : y > .97 ? y + T - 1.15 : .3 + (y - .3) * (T - .48) / .67; dress(k, w, 'WallGreen_1m', 0, 1.151, { half: true, y: to(top), t });
  for (const h of w.holes) if (h.win && h.y < top && h.y > .62) dress(k, w, 'WallGreen_1m', 0, 1.151, { half: true, y: to(h.y - .1), t, runs: [[h.x - h.w / 2 - .13, h.x + h.w / 2 + .13]] });
}
/** Ceiling beams between two walls. */
export function beams(k: Kit, id: RoomId, along: 'x' | 'z', n: number, w = .16, h = .18, layer: Layer = 'mahogany', o: Opt = {}) { const [x0, , z0, x1, y1, z1] = ROOM[id].box; for (let i = 0; i < n; i++) { const t = (i + 1) / (n + 1); if (along === 'x') k.box((x0 + x1) / 2, y1 - h, z0 + (z1 - z0) * t, x1 - x0, h, w, layer, { skip: 'YxX', b: .008, ...o }); else k.box(x0 + (x1 - x0) * t, y1 - h, (z0 + z1) / 2, w, h, z1 - z0, layer, { skip: 'YzZ', b: .008, ...o }); } }

/** Straight flight climbing towards local -z from (0, 0, 0). */
export function stairs(k: Kit, n: number, rise: number, run: number, w: number, layer: Layer, o: Opt & { runner?: Layer; nose?: number } = {}) {
  const nose = o.nose ?? .025, R = (n - 1) * run, H = n * rise;
  for (let i = 0; i < n; i++) {
    const y = i * rise, z = -i * run; k.plain = true;
    k.rect(new Vector3(-w / 2, y, z), X, Y, w, rise - (i < n - 1 ? .03 : 0), layer, { ...o, uv: [i * .37, i * .61], v: true });
    if (i < n - 1) { k.box(0, y + rise - .03, z - run / 2 + nose / 2, w, .03, run + nose, layer, { ...o, b: .008, uv: [i * .53, i * .29], v: true, skip: 'z' }); if (o.runner) { const rw = w * .62, q = 1 / rw, at = i * (rise + run) * q, r: Opt = { v: true, k: [q, q] }; k.rect(new Vector3(-rw / 2, y + rise + .006, z + nose), X, Z.clone().negate(), rw, run, o.runner, { ...r, uv: [0, at + rise * q] }); k.rect(new Vector3(-rw / 2, y, z + .004), X, Y, rw, rise - .03, o.runner, { ...r, uv: [0, at] }); k.rect(new Vector3(-rw / 2, y + rise - .034, z + nose + .004), X, Y, rw, .04, o.runner, { ...r, uv: [0, at + (rise - .034) * q] }); /* one width of the pattern covers the runner */ k.cyl([-rw / 2 - .03, y + rise * .06 + .006, z + .014], [rw / 2 + .03, y + rise * .06 + .006, z + .014], .007, .007, 'brass', { seg: 6 }); } }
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
