// Assets/*.glb -> public/models: quantized meshopt geometry with a low LOD, trimmed animation, and the pictures
// as they are (src/engine/pictures.ts packs them on the graphics card).
// The set pieces of src/data/models.ts keep their named moving parts; everything that stands still becomes one mesh, cut fine
// enough to carry baked light per vertex. Files that have not changed are skipped.
import { type AnimationChannel, Document, Logger, NodeIO, type Primitive, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cutLoose, hitShapes, planFor } from './creatures.ts';
import { append, cut, without, type Verts } from './mesh.ts';
import { KITS, SET_MODELS, type SetModel } from '../src/data/models.ts';

const ROOT = resolve(import.meta.dirname, '..'), OUT = resolve(ROOT, 'public/models');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const quiet = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

type Kind = 'color' | 'normal' | 'orm';
/** Pictures stay the JPEGs they came as, unless the game needs them smaller. The game packs them for the graphics card itself. */
async function image(bytes: Uint8Array, file: string, max: number): Promise<number> {
  const s = sharp(bytes), { width, format } = await s.metadata(), out = width! <= max && format === 'jpeg' ? bytes : await s.resize(Math.min(max, width!), null, { kernel: 'lanczos3' }).jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer(); await writeFile(file, out); return out.byteLength;
}

interface Actor { name: string; /** size of the low version against the full one */ lod?: number; /** largest edge length of the textures */ normal?: number; orm?: number }
const GUESTS = ['ashcombe', 'lisle', 'merrow', 'pryce', 'thole', 'vane'];
const MODELS: Actor[] = [
  { name: 'footman', lod: .28 }, { name: 'hound', lod: .3 }, { name: 'groom', lod: .35 }, { name: 'household', lod: .4 }, { name: 'provost38', orm: 2048 }, { name: 'huntsman12', orm: 2048 },
  ...GUESTS.map((g): Actor => ({ name: 'guest_' + g, lod: .3, normal: 1024 })),
  { name: 'ines_hands', orm: 2048 }, { name: 'ines_wounded_hand' }, { name: 'items' }, { name: 'items_large' }, { name: 'papers' },
];

const time = (f: string) => existsSync(f) ? statSync(f).mtimeMs : 0, SELF = resolve(ROOT, 'tools/models.ts'), BODY = resolve(ROOT, 'tools/creatures.ts');
type Send = (t: Texture | null, kind: Kind, size: number, as?: string) => void;

export async function buildModels(force = false) {
  mkdirSync(OUT, { recursive: true }); for (const f of readdirSync(OUT)) if (f.endsWith('.ktx2')) rmSync(resolve(OUT, f)); // left over from when the blocks were made here
  const jobs: Promise<unknown>[] = [], built: string[] = [], missing: string[] = [], sets = Object.keys(SET_MODELS), kits = new Set<string>(KITS);
  let before = 0, after = 0;
  for (const name of new Set([...MODELS.map((m) => m.name), ...sets, ...KITS])) {
    const src = resolve(ROOT, 'Assets', `${name}.glb`), file = resolve(OUT, name + (kits.has(name) && !MODELS.some((m) => m.name === name) ? '_color.jpg' : '.glb')); if (!existsSync(src)) { missing.push(name); continue; }
    if (!force && time(file) > Math.max(time(src), time(SELF), planFor(name) ? time(BODY) : 0)) continue;
    const doc = await io.read(src), mine: Promise<unknown>[] = []; before += statSync(src).size; built.push(name);
    const send: Send = (t, kind, size, as = kind) => { if (t) mine.push(image(t.getImage()!, resolve(OUT, `${name}_${as}.jpg`), size).then((n) => { after += n; })); };
    if (kits.has(name) && !MODELS.some((m) => m.name === name)) { await buildKit(doc, name, send); jobs.push(...mine); continue; }
    if (SET_MODELS[name]) await buildSet(doc, name, SET_MODELS[name], send); else await buildActor(doc, MODELS.find((m) => m.name === name)!, send);
    jobs.push(Promise.all(mine).then(async () => { // the GLB is written last: its date says that everything beside it is complete
      await io.write(file, doc); after += statSync(file).size;
    }));
  }
  await Promise.all(jobs); writeFileSync(resolve(OUT, 'built.txt'), [...new Set([...MODELS.map((m) => m.name), ...sets, ...KITS])].filter((n) => !missing.includes(n)).join('\n')); if (missing.length) console.log(`models: not here yet, stand-ins are used: ${missing.join(', ')}`);
  console.log(built.length ? `models: ${built.join(', ')}: ${(before / 1048576).toFixed(1)} MB of GLB -> ${(after / 1048576).toFixed(1)} MB` : 'models: up to date');
}

/** Furniture: the house builder takes the geometry, so only the pictures go into the game. Paintings lie side by side in one of them. */
async function buildKit(doc: Document, name: string, send: Send) {
  const all = doc.getRoot().listMaterials(), m = all.find((x) => x.getNormalTexture())!, seas = all.filter((x) => /^Painting\d$/.test(x.getName())).sort((a, b) => a.getName() < b.getName() ? -1 : 1); send(m.getNormalTexture(), 'normal', 2048); send(m.getMetallicRoughnessTexture(), 'orm', 1024);
  if (seas.length) await sharp({ create: { width: 1024 * seas.length, height: 768, channels: 3, background: '#000' } }).composite(seas.map((s, i) => ({ input: Buffer.from(s.getBaseColorTexture()!.getImage()!), left: i * 1024, top: 0 }))).jpeg({ quality: 90, chromaSubsampling: '4:4:4' }).toFile(resolve(OUT, `${name}_pictures.jpg`));
  send(m.getBaseColorTexture(), 'color', 4096);
}

/** Creatures, guns, hands and small things: one texture set, and for creatures a low version of every mesh. */
async function buildActor(doc: Document, { name, lod, normal = 2048, orm = 1024 }: Actor, send: Send) {
  const m = doc.getRoot().listMaterials().find((x) => x.getBaseColorTexture())!;
  send(m.getBaseColorTexture(), 'color', 4096); send(m.getNormalTexture() ?? await plain(doc, 128, 128, 255), 'normal', normal); send(m.getMetallicRoughnessTexture() ?? await plain(doc, 255, 225, 0), 'orm', orm);
  doc.getRoot().listTextures().forEach((t) => t.dispose()); // the images live beside the GLB, so `prune` below must keep the coordinates
  for (const a of doc.getRoot().listAnimations()) for (const c of a.listChannels()) if (c.getTargetPath() === 'scale' && flat(c)) { c.getSampler()?.dispose(); c.dispose(); } // nothing here ever grows
  for (const n of doc.getRoot().listNodes()) if (n.getMesh() && !n.getSkin()) n.setExtras({ ...n.getExtras(), at: n.getTranslation() }); // packing shifts the nodes, and `part` in src/engine/actor.ts needs their true origin
  const plan = planFor(name); if (plan) { cutLoose(doc, plan); hitShapes(doc, plan); }
  if (lod) for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh || !node.getSkin() || node.getName().startsWith('loose-')) continue;
    const low = doc.createMesh(mesh.getName() + '_low');
    for (const p of mesh.listPrimitives()) { const c = p.clone(); weldPrimitive(c); simplifyPrimitive(c, { simplifier: MeshoptSimplifier, ratio: lod, error: .012 }); low.addPrimitive(c); }
    const n = doc.createNode(node.getName() + '_low').setMesh(low).setSkin(node.getSkin()); (node.getParentNode() ?? doc.getRoot().getDefaultScene()!).addChild(n);
  }
  await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
}

/** Stands in for a picture the model does without: paper is flat and dull everywhere. */
const plain = async (doc: Document, r: number, g: number, b: number) => doc.createTexture().setMimeType('image/jpeg').setImage(new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g, b } } }).jpeg({ quality: 95 }).toBuffer()));
const flat = (c: AnimationChannel) => { const o = c.getSampler()!.getOutput()!, e = [0, 0, 0]; for (let i = 0; i < o.getCount(); i++) if (o.getElement(i, e).some((v) => Math.abs(v - 1) > 1e-4)) return false; return true; };

/** A set piece: still parts are joined per material, long triangles are cut, and parts never share data (each has its own light). */
async function buildSet(doc: Document, name: string, def: SetModel, send: Send) {
  const root = doc.getRoot(), main = root.listMaterials().find((m) => m.getNormalTexture())!; main.setName(name);
  send(main.getBaseColorTexture(), 'color', 4096); send(main.getNormalTexture(), 'normal', 2048); send(main.getMetallicRoughnessTexture(), 'orm', 1024);
  for (const m of root.listMaterials()) if (m !== main && m.getEmissiveTexture()) send(m.getEmissiveTexture(), 'color', 1024, m.getName().toLowerCase());
  root.listTextures().forEach((t) => t.dispose());
  for (const n of root.listNodes()) { const p = def.place?.[n.getName()]; if (p) n.setTranslation([p[0], 0, p[1]]).setRotation([0, Math.sin(p[2] / 2), 0, Math.cos(p[2] / 2)]); }
  const moved = new Set(root.listAnimations().flatMap((a) => a.listChannels().map((c) => c.getTargetNode())));
  const still = root.listNodes().filter((n) => { if (!n.getMesh() || n.getSkin() || !/^Body/.test(n.getName()) && !def.still?.test(n.getName())) return false; for (let p: typeof n | null = n; p; p = p.getParentNode()) if (moved.has(p)) return false; return true; });
  const parts = new Map<string, { m: ReturnType<Primitive['getMaterial']>; v: Verts }>();
  for (const n of still) { const W = n.getWorldMatrix(); for (const p of n.getMesh()!.listPrimitives()) { const m = p.getMaterial(), key = m?.getName() ?? '', to = parts.get(key) ?? parts.set(key, { m, v: { p: [], n: [], uv: [], i: [] } }).get(key)!; append(to.v, verts(p), W); } n.setMesh(null); }
  if (def.without) for (const p of parts.values()) { const n = p.v.i.length; p.v = without(p.v, def.without); if (n !== p.v.i.length) console.log(`models: ${name}: ${(n - p.v.i.length) / 3} triangles left out`); }
  const mesh = doc.createMesh('Still'), buf = root.listBuffers()[0]; for (const { m, v } of parts.values()) mesh.addPrimitive(write(doc, buf, cut(v, .5), m)); root.getDefaultScene()!.addChild(doc.createNode('Still').setMesh(mesh));
  for (const n of root.listNodes()) { if (n.getName() === 'Still' || n.getSkin() || !n.getMesh()) continue; const own = doc.createMesh(n.getName()); for (const p of n.getMesh()!.listPrimitives()) own.addPrimitive(write(doc, buf, cut(verts(p), .5), p.getMaterial())); n.setMesh(own); }
  await doc.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
}
function verts(p: Primitive): Verts { const read = (s: string, k: number) => { const a = p.getAttribute(s), n = p.getAttribute('POSITION')!.getCount(), o = new Array<number>(n * k).fill(0), e = [0, 0, 0, 0]; if (a) for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < k; c++) o[i * k + c] = e[c]; } return o; }; const I = p.getIndices(), P = read('POSITION', 3); return { p: P, n: read('NORMAL', 3), uv: read('TEXCOORD_0', 2), i: I ? Array.from(I.getArray()!) : Array.from({ length: P.length / 3 }, (_, i) => i) }; }
function write(doc: Document, buf: ReturnType<ReturnType<Document['getRoot']>['listBuffers']>[number], v: Verts, m: ReturnType<Primitive['getMaterial']>) { const acc = (a: Float32Array | Uint32Array, t: 'VEC3' | 'VEC2' | 'SCALAR') => doc.createAccessor().setArray(a as Float32Array<ArrayBuffer>).setType(t).setBuffer(buf), p = doc.createPrimitive().setMaterial(m).setAttribute('POSITION', acc(new Float32Array(v.p), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(v.n), 'VEC3')).setIndices(acc(new Uint32Array(v.i), 'SCALAR')); if (m?.getName() !== 'glass' && m?.getName() !== 'glassware') p.setAttribute('TEXCOORD_0', acc(new Float32Array(v.uv), 'VEC2')); return p; }

import { isMainThread } from 'node:worker_threads';
if (isMainThread && process.argv[1]?.endsWith('models.ts')) await buildModels(process.argv.includes('--force'));
