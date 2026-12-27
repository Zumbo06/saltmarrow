// The furniture kits of Assets/: every named part once, around its own origin with its front towards +z. Rooms place parts
// by name (`Kit.part`); the builder then joins all parts of a room that share a texture set into one mesh with baked light.
import { getBounds, type Document, type Node } from '@gltf-transform/core';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { FROM_KIT, type Layer } from '../src/data/materials.ts';
import { BUILDING, KITS, type Solid } from '../src/data/models.ts';
import { cut, slab, type Verts } from './mesh.ts';
import { floats, io, place } from './sets.ts';

/** `main` carries the textures of its kit, `picture` a painting, the others are plain glass or shine by themselves. */
export type Kind = 'main' | 'picture' | 'glass' | 'lamp' | 'fire' | 'ember';
export interface Piece { kind: Kind; P: Float32Array; N: Float32Array; UV: Float32Array; C: Float32Array; I: Uint32Array }
export interface Stock { kit: string; box: Solid; pieces: Piece[] }
const stocks = new Map<string, Stock>(), KIND: Record<string, Kind> = { glass: 'glass', glassware: 'glass', formal: 'glass', lamp: 'lamp', fire: 'fire', ember: 'ember' };
/** Paintings share one picture, side by side in the order of their numbers. */
export const PAINTINGS = 3;

// ---- what stops a person. Without an entry it is the box around the part.
const HUNG = /^(Rug|Painting|WallLamp|CagedLamp|Chandelier|KeyRack|LodgeShelf|JarShelf|MedicineShelf|SpecimenShelf|GunRack|MountedPike|AntlerTrophy|OvermantelMirror|PotRack|ChainHoist|HangingBasket|Curtain|Pipe|ShipModel|Birdcage|WateringCan|ShaftGrating|PlaceCard\w+|HalesHat|TobiasOrrin|\w*Frame(Wide|Dark|In)?$)/;
const top = (x0: number, z0: number, x1: number, z1: number, y: number, s = 1): Solid[] => [[x0, 0, z0, x1, y, z1, s]];
const SHAPE: Record<string, Solid[]> = {
  ConsoleTable: top(-.64, -.43, .64, .04, .88), HallChair: [[-.24, 0, -.42, .24, .48, 0, 1], [-.2, .48, -.45, .2, 1.2, -.36, 1]], PotStove: top(-.23, -.22, .23, .24, .72, 2), CoatStand: top(-.2, -.2, .2, .2, 1.9), UmbrellaStand: top(-.15, -.15, .15, .15, .7, 2),
  Sideboard: [[-1.01, 0, -.61, 1.01, .92, .03, 1], [-1.01, .92, -.61, 1.01, 1.62, -.46, 1]], Dresser: [[-.86, 0, -.55, .86, .9, .03, 1], [-.86, .9, -.55, .86, 2.28, -.2, 1]], KitchenRange: [[-1, 0, -.7, 1, .87, .06, 2], [-1, 1.75, -.7, 1, 2.6, 0, 2]], Sink: top(-.5, -.54, .5, -.02, .9, 0), WorkTable: top(-1.13, -.82, 1.13, -.02, .82), ChoppingBlock: top(-.32, -.27, .32, .27, .74),
  Fireplace: [[-.93, 0, -.36, -.52, 1.1, .1, 0], [.52, 0, -.36, .93, 1.1, .1, 0], [-.93, .9, -.36, .93, 1.29, .12, 0], [-.52, 0, -.36, .52, .9, -.1, 0], [-.93, 0, .1, .93, .05, .47, 0]],
  WritingDesk: top(-.79, -.75, .79, .02, .75), SpecimenCase: top(-.6, -.49, .6, .05, .97), SideTableRound: top(-.28, -.28, .28, .28, .7), LeatherOttoman: top(-.35, -.35, .35, .35, .4, 3), LibraryLadder: [[-.22, 0, -.3, .22, 1.3, .05, 1]],
  PalmPot: [[-.24, 0, -.24, .24, .42, .24, 0], [-.07, .42, -.07, .07, 1.7, .07, 1]], BroadleafPot: top(-.2, -.2, .2, .2, .34, 0), FernPot: top(-.2, -.2, .2, .2, .32, 0), PlanterTrough: top(-.84, -.34, .84, .34, .47), IronBench: [[-.7, 0, -.2, .7, .46, .27, 1], [-.7, .46, -.34, .7, 1, -.2, 2]], GardenTable: top(-.4, -.4, .4, .4, .74, 2), PottingTable: top(-.75, -.6, .75, 0, .88),
  PondBasin: [[-1.37, 0, -.56, 1.37, .5, .56, 0], [-.56, 0, -1.37, .56, .5, 1.37, 0], [-1, 0, -1, 1, .5, 1, 0]],
  BedsideTable: top(-.22, -.39, .22, .04, .65), ChestOfDrawers: top(-.53, -.5, .53, .03, .9), Washstand: top(-.45, -.48, .47, .02, .78), FlowerStand: top(-.2, -.2, .2, .2, .9), RushChair: [[-.2, 0, -.2, .2, .47, .19, 1], [-.2, .47, -.22, .2, .95, -.14, 1]], Radiator: top(-.4, -.08, .52, .08, .74, 2),
  ShutterHousing: [[-1.25, 0, -.02, -1.07, 2.49, .13, 2], [1.07, 0, -.02, 1.28, 2.49, .24, 2], [-1.25, 2.49, -.08, 1.25, 2.95, .32, 2]],
  Workbench: top(-.95, -.72, .95, .02, .87), CoalBunker: top(-.76, -.97, .76, .05, 1), BarrelOnStand: top(-.33, -.44, .33, .46, .69), CrateOpen: top(-.42, -.3, .42, .4, .5),
  InspectorHale: [[-.3, 0, 0, .3, .8, .42, 3], [-.3, 0, .42, .3, .25, 1.1, 3]], Gardener: [],
  Stretcher: top(-1.1, -.32, 1.1, .32, .58, 3), WellLampPost: top(-.12, -.12, .12, .12, 2.5, 2), SteamValvePost: top(-.2, -.2, .2, .2, 1.37, 2), ChainAnchor: top(-.3, -.3, .3, .3, .5, 2), ScrubSink: top(-.55, -.5, .55, -.02, .95, 0), ObservationBench_2m: [[-1, 0, -.24, 1, .46, .18, 1], [-1, .46, -.24, 1, .86, -.14, 1]],
};
const SOUND: [RegExp, number][] = [[/^(Leather|Porter)/, 3], [/^(Garden|Heating|Bucket|CoalScuttle|Gas|Instrument|Orrin|GalleryRail|ValveShutter)/, 2]];
/** Boxes that stand for a part, in its own metres; none for what hangs or lies flat. */
export function solids(name: string): Solid[] { if (HUNG.test(name)) return []; const b = stock(name).box; return SHAPE[name] ?? [[b[0], b[1], b[2], b[3], b[4], b[5], SOUND.find(([r]) => r.test(name))?.[1] ?? 1]]; }
export function stock(name: string): Stock { const s = stocks.get(name); if (!s) throw new Error(`No kit in Assets/ has a part called ${name}`); return s; }

type Shape = (v: Verts) => Verts; const moved = (v: Verts, fn: (x: number, y: number, z: number) => [number, number, number]) => { for (let i = 0; i < v.p.length; i += 3) [v.p[i], v.p[i + 1], v.p[i + 2]] = fn(v.p[i], v.p[i + 1], v.p[i + 2]); return v; };
/** The half of a door frame that faces a room, drawn out to the middle of the wall. Each room has its own half. */
const half = (mid: number, deep = .152): Shape => (v) => moved(slab(v, 2, -mid, 9), (x, y, z) => [x, y, z < 0 ? z * deep / mid : z]);
const only = (keep: (lo: number[], hi: number[]) => boolean): Shape => (v) => { const i: number[] = []; for (let t = 0; t < v.i.length; t += 3) { const q = [0, 1, 2].map((c) => [0, 1, 2].map((k) => v.p[v.i[t + k] * 3 + c])); if (keep(q.map((a) => Math.min(...a)), q.map((a) => Math.max(...a)))) i.push(v.i[t], v.i[t + 1], v.i[t + 2]); } return { ...v, i }; };
const drops = (lo: number[], hi: number[]) => Math.min(Math.abs(lo[0]), Math.abs(hi[0])) < .569 && hi[1] < 2.41 && hi[2] < -.012 || lo[0] < 0 && hi[0] > 0 && hi[1] < 2.41 && hi[2] < -.012;
const VARIANTS: Record<string, [string, Shape][]> = {
  DoorFrame: [['DoorFrame', half(.075)], ['DoorFrameWide', (v) => moved(half(.075)(v), (x, y, z) => [x + Math.max(-.49, Math.min(.49, x)), y, z])]], DoorFrameDark: [['DoorFrameDark', half(.075)]], TheatreDoorFrame: [['TheatreDoorFrame', half(.075)]], ConservatoryDoorFrame: [['ConservatoryDoorFrame', half(.06)]],
  FrontDoorFrame: [['FrontDoorFrame', half(.11, .19)], ['FrontDoorFrameIn', (v) => { const w = slab(v, 2, -9, -.111); for (let i = 0; i < w.n.length; i += 3) { w.n[i] *= -1; w.n[i + 2] *= -1; } return moved(w, (x, y, z) => [-x, y, -z - .22 < 0 ? (-z - .22) * .21 / .11 : -z - .22]); }]],
  ValveShutter: [['ValveShutterFrame', only((a, b) => !drops(a, b))], ['ValveShutterPanel', only(drops)]],
};
/** Call once before any room is built. */
export async function loadStock() {
  if (stocks.size) return; await Promise.all([loadBlocks(), ...KITS.map(async (kit) => {
    const f = resolve(import.meta.dirname, `../Assets/${kit}.glb`); if (!existsSync(f)) throw new Error(`Assets/${kit}.glb is missing. The rooms are furnished from it.`);
    const doc = await io().read(f), scene = doc.getRoot().listScenes()[0]; let tops = scene.listChildren(); while (tops.length === 1 && !tops[0].getMesh()) tops = tops[0].listChildren(); const colour = await colours(doc);
    for (const n of tops) { for (const [as, shape] of VARIANTS[n.getName()] ?? [[n.getName(), null]]) { const s = take(kit, n, colour, shape); if (s) stocks.set(as, s); } }
  })]);
}
// ---- the building kit: pieces of wall, window and railing whose materials tile like the surfaces of the house
export type Block = Map<Layer, Verts>;
const blocks = new Map<string, Block>(), cutouts = new Map<string, Block>();
async function loadBlocks() {
  const f = resolve(import.meta.dirname, `../Assets/${BUILDING}.glb`); if (!existsSync(f)) throw new Error(`Assets/${BUILDING}.glb is missing. The walls are built from it.`);
  let tops = (await io().read(f)).getRoot().listScenes()[0].listChildren(); while (tops.length === 1 && !tops[0].getMesh()) tops = tops[0].listChildren();
  for (const top of tops) { const at = top.getWorldTranslation(), b: Block = new Map(); top.traverse((n) => { const W = n.getWorldMatrix() as number[]; for (let c = 0; c < 3; c++) W[12 + c] -= at[c]; for (const p of n.getMesh()?.listPrimitives() ?? []) { const l = FROM_KIT[p.getMaterial()!.getName()]; if (!l) continue; const P = floats(p, 'POSITION', 3), N = floats(p, 'NORMAL', 3); place(P, N, W); const v = b.get(l) ?? b.set(l, { p: [], n: [], uv: [], i: [] }).get(l)!, o = v.p.length / 3; for (const x of P) v.p.push(x); for (const x of N) v.n.push(x); for (const x of floats(p, 'TEXCOORD_0', 2)) v.uv.push(x); const I = p.getIndices()!.getArray()!; for (let t = 0; t < I.length; t += 3) { const [A, B, C] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((c) => P[B + c] - P[A + c]), w = [0, 1, 2].map((c) => P[C + c] - P[A + c]), up = (u[1] * w[2] - u[2] * w[1]) * N[A] + (u[2] * w[0] - u[0] * w[2]) * N[A + 1] + (u[0] * w[1] - u[1] * w[0]) * N[A + 2]; v.i.push(I[t] + o, I[t + (up < 0 ? 2 : 1)] + o, I[t + (up < 0 ? 1 : 2)] + o); } } }); blocks.set(top.getName(), b); }
}
export function block(name: string): Block { const b = blocks.get(name); if (!b) throw new Error(`Assets/${BUILDING}.glb has no part called ${name}`); return b; }
/** What stands out from a wall piece between two heights, without its flat face, its back and its cut ends. `half` takes only the left half of its width. */
export function raised(name: string, lo: number, hi: number, half = false): Block {
  const key = [name, lo, hi, half].join(), done = cutouts.get(key); if (done) return done; const out: Block = new Map();
  for (const [l, a] of block(name)) { let w = 0; for (let i = 0; i < a.p.length; i += 3) w = Math.max(w, a.p[i]); const at = (i: number, c: number) => a.p[i * 3 + c], keep: Verts = { ...a, i: [] };
    for (let t = 0; t < a.i.length; t += 3) { const v = [a.i[t], a.i[t + 1], a.i[t + 2]]; if (Math.max(...v.map((i) => at(i, 2))) < 5e-4 || v.every((i) => Math.abs(Math.abs(at(i, 0)) - w) < 1e-3)) continue; keep.i.push(...v); }
    let r = slab(keep, 1, lo, hi); if (half) r = slab(r, 0, -w, 0); if (r.i.length) out.set(l, r); }
  cutouts.set(key, out); return out;
}
/** Colour a point of the texture throws back into the room, read from a small copy. */
async function colours(doc: Document) {
  const m = doc.getRoot().listMaterials().find((x) => x.getNormalTexture() || x.getName() === 'papers')!, S = 512, get = async (b: Uint8Array | null) => new Uint8Array(await sharp(b!).resize(S, S).ensureAlpha().raw().toBuffer()), [col, orm] = await Promise.all([get(m.getBaseColorTexture()!.getImage()), m.getMetallicRoughnessTexture() ? get(m.getMetallicRoughnessTexture()!.getImage()) : new Uint8Array(S * S * 4)]);
  return (u: number, v: number, o: Float32Array, at: number) => { const f = (x: number) => Math.min(S - 1, Math.max(0, x * S | 0)), i = (f(v) * S + f(u)) * 4; for (let c = 0; c < 3; c++) o[at + c] = Math.min(.85, (col[i + c] / 255) ** 2.2 * (1 - .4 * orm[i + 2] / 255)); };
}
function take(kit: string, top: Node, colour: Awaited<ReturnType<typeof colours>>, shape: Shape | null): Stock | null {
  const at = top.getWorldTranslation(), by = new Map<Kind, Verts>(), nodes: Node[] = []; top.traverse((n) => { if (n.getMesh()) nodes.push(n); }); if (!nodes.length) return null;
  for (const n of nodes) { const W = n.getWorldMatrix() as number[]; W[12] -= at[0]; W[13] -= at[1]; W[14] -= at[2]; for (const p of n.getMesh()!.listPrimitives()) {
    const name = p.getMaterial()!.getName(), sea = /^Painting(\d)$/.exec(name), kind: Kind = sea ? 'picture' : KIND[name] ?? 'main', P = floats(p, 'POSITION', 3), N = floats(p, 'NORMAL', 3), UV = floats(p, 'TEXCOORD_0', 2); place(P, N, W); if (sea) for (let i = 0; i < UV.length; i += 2) UV[i] = (Math.min(1, Math.max(0, UV[i])) + +sea[1]) / PAINTINGS;
    const to = by.get(kind) ?? by.set(kind, { p: [], n: [], uv: [], i: [] }).get(kind)!, b = to.p.length / 3; for (const v of P) to.p.push(v); for (const v of N) to.n.push(v); for (const v of UV) to.uv.push(Math.min(1, Math.max(0, v))); for (const v of p.getIndices()!.getArray()!) to.i.push(v + b);
  } }
  if (shape) for (const [kind, v] of by) { const w = shape(v); if (w.i.length) by.set(kind, w); else by.delete(kind); }
  const pieces = [...by].map(([kind, raw]): Piece => { const v = kind === 'main' || kind === 'picture' ? cut(raw, .45) : raw, UV = new Float32Array(v.uv), C = new Float32Array(v.p.length); for (let i = 0; i < C.length / 3; i++) if (kind === 'main') colour(UV[i * 2], UV[i * 2 + 1], C, i * 3); else C.fill(.12, i * 3, i * 3 + 3); return { kind, P: new Float32Array(v.p), N: new Float32Array(v.n), UV, C, I: new Uint32Array(v.i) }; });
  const { min, max } = getBounds(top); return { kit, pieces, box: [min[0] - at[0], min[1] - at[1], min[2] - at[2], max[0] - at[0], max[1] - at[1], max[2] - at[2], 1] };
}
