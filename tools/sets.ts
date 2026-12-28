// Reads the finished models back for the house builder: their triangles block and colour the light, their vertices receive it.
import { NodeIO, Logger, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { MANOR, SET_MODELS } from '../src/data/models.ts';
import { carve, cut, type Verts } from './mesh.ts';

const ROOT = resolve(import.meta.dirname, '..');
export type M4 = number[];
/** One mesh of a piece in the piece's own space. `node` is its index in the file; `lit` meshes carry baked light, `blocks` throws shadows. */
export interface Part { node: number; lit: boolean; blocks: boolean; P: Float32Array; N: Float32Array; C: Float32Array; I: Uint32Array }
interface ManorPart { node: string; material: string; P: Float32Array; N: Float32Array; UV: Float32Array; I: Uint32Array }
/** Everything of the model behind this line can never be seen from the forecourt. */
const FRONT = 6.6;
const pieces = new Map<string, Part[]>(); let manor: ManorPart[] | null = null;
/** The island in world metres, one mesh per material, with a doorway cut and without the inner walls that the real rooms replace.
 *  The real hall reaches further forward than the front of the model. The pieces of front wall that stand inside it come back marked as `cover`: the game shows them only from outside. */
export function island(door: { x: number; w: number; h: number }): { node: string; layer: string; v: Verts; cover?: true }[] | null {
  if (!manor) return null; const [ax, ay, az] = MANOR.at, inner = [door.x - 7.4, -1, -13, door.x + 7.4, 7.6, 10.3], hole = [door.x - door.w / 2, -.02, 10, door.x + door.w / 2, door.h, 10.7], out: { node: string; layer: string; v: Verts; cover?: true }[] = [];
  for (const p of manor) {
    if (p.node === 'Sea' || p.node === 'WindowsLit' || p.material === 'pane') continue; let v: Verts = { p: Array.from(p.P, (c, i) => c + [ax, ay, az][i % 3]), n: Array.from(p.N), uv: Array.from(p.UV), i: Array.from(p.I) };
    if (p.node === 'House' || p.node.startsWith('Windows')) { const inside = (i: number) => [0, 1, 2].every((c) => v.p[i * 3 + c] > inner[c] && v.p[i * 3 + c] < inner[c + 3]), keep: number[] = [], front: number[] = []; for (let t = 0; t < v.i.length; t += 3) { const q = [v.i[t], v.i[t + 1], v.i[t + 2]]; if (!q.every(inside)) keep.push(...q); else if (Math.max(...q.map((i) => v.p[i * 3 + 2])) > FRONT) front.push(...q); }
      if (front.length) out.push({ node: p.node, layer: p.material, v: cut({ ...v, i: front }, 2.6), cover: true }); v.i = keep; v = carve(v, hole); }
    out.push({ node: p.node, layer: p.material === 'palm' ? 'leaf' : p.material, v: cut(v, 2.6) });
  }
  return out;
}
export const has = (name: string) => pieces.has(name), piece = (name: string) => pieces.get(name)!;

export const io = () => new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
/** Call once before any room is built. */
export async function loadSets() {
  if (pieces.size || manor) return; await MeshoptDecoder.ready;
  await Promise.all(Object.keys(SET_MODELS).map(async (name) => { const f = resolve(ROOT, `public/models/${name}.glb`), src = resolve(ROOT, `Assets/${name}.glb`); if (existsSync(f) && existsSync(src)) pieces.set(name, await read(name, await io().read(f), await io().read(src))); }));
  const f = resolve(ROOT, `Assets/${MANOR.file}.glb`); if (existsSync(f)) { const d = await io().read(f); manor = d.getRoot().listNodes().filter((n) => n.getMesh()).flatMap((n) => n.getMesh()!.listPrimitives().map((p) => { const W = n.getWorldMatrix(), P = floats(p, 'POSITION', 3), N = floats(p, 'NORMAL', 3); place(P, N, W); return { node: n.getName(), material: p.getMaterial()!.getName(), P, N, UV: floats(p, 'TEXCOORD_0', 2), I: Uint32Array.from(p.getIndices()!.getArray()!) }; })); }
}
type Prim = ReturnType<NonNullable<ReturnType<Node['getMesh']>>['listPrimitives']>[number];
export function floats(p: Prim, name: string, k: number) { const a = p.getAttribute(name), n = p.getAttribute('POSITION')!.getCount(), o = new Float32Array(n * k), e = [0, 0, 0, 0]; if (a) for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < k; c++) o[i * k + c] = e[c]; } return o; }
/** Moves points and directions. Scale is even in every model (quantised files carry one per node), so directions only need unit length. */
export function place(P: Float32Array, N: Float32Array, m: M4) { for (let i = 0; i < P.length; i += 3) { const [x, y, z] = [P[i], P[i + 1], P[i + 2]], [a, b, c] = [N[i], N[i + 1], N[i + 2]], n = [0, 0, 0]; for (let k = 0; k < 3; k++) { P[i + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]; n[k] = m[k] * a + m[4 + k] * b + m[8 + k] * c; } const l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) N[i + k] = n[k] / l; } }

async function read(name: string, doc: Document, src: Document): Promise<Part[]> {
  const root = doc.getRoot(), nodes = root.listNodes(), pose = root.listAnimations().find((a) => a.getName() === SET_MODELS[name].pose);
  if (pose) for (const c of pose.listChannels()) { const o = c.getSampler()!.getOutput()!, v = o.getElement(o.getCount() - 1, []) as any, n = c.getTargetNode()!; if (c.getTargetPath() === 'rotation') n.setRotation(v); else if (c.getTargetPath() === 'translation') n.setTranslation(v); else n.setScale(v); }
  // colour of every vertex from a small copy of the texture: what the piece throws back into the room
  const main = src.getRoot().listMaterials().find((m) => m.getNormalTexture())!, S = 256, get = async (b: Uint8Array | null) => new Uint8Array(await sharp(b!).resize(S, S, { kernel: 'cubic' }).ensureAlpha().raw().toBuffer()), col = await get(main.getBaseColorTexture()!.getImage()), orm = await get(main.getMetallicRoughnessTexture()!.getImage());
  const parts: Part[] = []; nodes.forEach((n, node) => { if (!n.getMesh()) return; const W = n.getSkin() ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : n.getWorldMatrix();
    for (const p of n.getMesh()!.listPrimitives()) {
      const m = p.getMaterial()!, P = floats(p, 'POSITION', 3), N = floats(p, 'NORMAL', 3), UV = floats(p, 'TEXCOORD_0', 2), C = new Float32Array(P.length), own = m.getName() === name; place(P, N, W);
      for (let i = 0; i < P.length / 3; i++) { const f = (v: number) => Math.min(S - 1, ((v % 1 + 1) % 1) * S | 0), o = (f(UV[i * 2 + 1]) * S + f(UV[i * 2])) * 4; for (let c = 0; c < 3; c++) C[i * 3 + c] = own ? Math.min(.85, (col[o + c] / 255) ** 2.2 * (1 - .4 * orm[o + 2] / 255)) : m.getBaseColorFactor()[c] * .5; }
      parts.push({ node, lit: own && !n.getSkin(), blocks: m.getAlphaMode() !== 'BLEND' && !n.getSkin(), P, N, C, I: Uint32Array.from(p.getIndices()!.getArray()!) });
    } });
  return parts;
}
