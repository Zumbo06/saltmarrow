// Assets/*.glb -> public/models: quantized meshopt geometry with a low LOD, trimmed animation, block-compressed textures.
// Also builds Ines's hand from the Footman's bare left hand (public-domain MakeHuman base).
import { Document, Logger, NodeIO, type Primitive, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodeBC5, encodeBC7, mips } from './bc.ts';
import { writeKTX2 } from './ktx.ts';
import { Pool } from './pool.ts';

const ROOT = resolve(import.meta.dirname, '..'), OUT = resolve(ROOT, 'public/models');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const quiet = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(quiet).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Worker job: one source image to one KTX2 file. */
export async function image(bytes: Uint8Array, file: string, kind: 'color' | 'normal' | 'orm', size: number): Promise<number> {
  const { data, info } = await sharp(bytes).resize(size, size, { kernel: 'lanczos3' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const m = mips(new Uint8Array(data), info.width, info.height, kind === 'color' ? 'srgb' : kind === 'normal' ? 'normal' : 'linear');
  return writeKTX2(file, kind === 'normal' ? 'BC5' : kind === 'color' ? 'BC7_SRGB' : 'BC7', size, size, m.map((l) => [kind === 'normal' ? encodeBC5(l.data, l.w, l.h) : encodeBC7(l.data, l.w, l.h)]));
}

const MODELS: { name: string; lod?: number }[] = [
  { name: 'footman', lod: .28 }, { name: 'hound', lod: .3 }, { name: 'groom', lod: .35 }, { name: 'household', lod: .4 }, { name: 'provost38' }, { name: 'huntsman12' },
];

export async function buildModels(pool: Pool) {
  mkdirSync(OUT, { recursive: true });
  const jobs: Promise<unknown>[] = [];
  let before = 0, after = 0;
  for (const { name, lod } of MODELS) {
    const src = resolve(ROOT, 'Assets', `${name}.glb`), doc = await io.read(src); before += statSync(src).size;
    const send = (t: Texture | null, kind: 'color' | 'normal' | 'orm', size: number) => t && jobs.push(pool.run<number>('image', t.getImage()!, resolve(OUT, `${name}_${kind}.ktx2`), kind, size).then((n) => { after += n; }));
    const m = doc.getRoot().listMaterials().find((x) => x.getBaseColorTexture())!, gun = !lod;
    send(m.getBaseColorTexture(), 'color', 2048); send(m.getNormalTexture(), 'normal', 2048); send(m.getMetallicRoughnessTexture(), 'orm', gun ? 2048 : 1024);
    doc.getRoot().listTextures().forEach((t) => t.dispose());
    if (lod) for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue;
      const low = doc.createMesh(mesh.getName() + '_low');
      for (const p of mesh.listPrimitives()) { const c = p.clone(); weldPrimitive(c); simplifyPrimitive(c, { simplifier: MeshoptSimplifier, ratio: lod, error: .012 }); low.addPrimitive(c); }
      const n = doc.createNode(node.getName() + '_low').setMesh(low).setSkin(node.getSkin()); (node.getParentNode() ?? doc.getRoot().getDefaultScene()!).addChild(n);
    }
    await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune({ keepLeaves: true, keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
    const file = resolve(OUT, `${name}.glb`); await io.write(file, doc); after += statSync(file).size;
    if (name === 'footman') { const hand = resolve(OUT, 'hand.glb'); await io.write(hand, await buildHand(await io.read(src))); after += statSync(hand).size; }
  }
  await Promise.all(jobs);
  console.log(`models: ${(before / 1048576).toFixed(1)} MB of GLB -> ${(after / 1048576).toFixed(1)} MB, GPU-ready`);
}

// ---------------------------------------------------------------- the hand

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'];
const JOINTS = ['hand_l', ...FINGERS.flatMap((f) => [1, 2, 3].map((k) => `${f}_0${k}_l`))];

interface HV { p: V3; w: Map<number, number> }

async function buildHand(src: Document): Promise<Document> {
  const skin = src.getRoot().listSkins()[0], names = skin.listJoints().map((j) => j.getName());
  const prim = src.getRoot().listMeshes()[0].listPrimitives()[0] as Primitive;
  const P = prim.getAttribute('POSITION')!, J = prim.getAttribute('JOINTS_0')!, W = prim.getAttribute('WEIGHTS_0')!, I = prim.getIndices()!;
  const world = new Map(skin.listJoints().map((j) => [j.getName(), j.getWorldTranslation() as V3]));
  // canonical frame: wrist at the origin, fingers along -z, back of the hand up
  const o = world.get('hand_l')!, fwd = norm(sub(world.get('middle_01_l')!, o)), across = sub(world.get('index_01_l')!, world.get('pinky_01_l')!);
  let up = norm(cross(across, fwd)); const zAxis: V3 = [-fwd[0], -fwd[1], -fwd[2]], thumb = sub(world.get('thumb_03_l')!, o);
  let right = norm(cross(up, zAxis)); up = norm(cross(zAxis, right));
  if (dot(right, thumb) < 0) { up = [-up[0], -up[1], -up[2]]; right = [-right[0], -right[1], -right[2]]; } // left hand, palm down: thumb points right
  const local = (p: V3): V3 => { const d = sub(p, o); return [dot(d, right), dot(d, up), dot(d, zAxis)]; };
  const jpos = JOINTS.map((n) => local(world.get(n)!));

  // collect and weld the hand's triangles
  const jmap = new Map(JOINTS.map((n, i) => [names.indexOf(n), i])), verts: HV[] = [], key = new Map<string, number>(), remap = new Map<number, number>(), tris: number[] = [];
  const isHand = (v: number) => { const j = J.getElement(v, [0, 0, 0, 0]), w = W.getElement(v, [0, 0, 0, 0]); let b = 0; for (let k = 1; k < 4; k++) if (w[k] > w[b]) b = k; return jmap.has(j[b]); };
  const weld = (v: number) => {
    if (remap.has(v)) return remap.get(v)!;
    const p = local(P.getElement(v, [0, 0, 0]) as V3), k = p.map((c) => Math.round(c * 2e4)).join();
    let i = key.get(k);
    if (i === undefined) { i = verts.length; key.set(k, i); const j = J.getElement(v, [0, 0, 0, 0]), w = W.getElement(v, [0, 0, 0, 0]), m = new Map<number, number>(); for (let c = 0; c < 4; c++) if (w[c] > 0) { const t = jmap.get(j[c]) ?? 0; m.set(t, (m.get(t) ?? 0) + w[c]); } verts.push({ p, w: m }); }
    remap.set(v, i); return i;
  };
  for (let t = 0; t < I.getCount(); t += 3) { const v = [0, 1, 2].map((k) => I.getScalar(t + k)); if (!v.every(isHand)) continue; const [a, b, c] = v.map(weld); if (a !== b && b !== c && a !== c) tris.push(a, b, c); }

  let mesh = { verts, tris }; for (let k = 0; k < 2; k++) mesh = loop(mesh);

  // sculpt and paint: nails, knuckles, tendons, blood under the skin
  const n = mesh.verts.length, col = new Float32Array(n * 4), nrm0 = normals(mesh);
  const dorsal: V3[] = FINGERS.map((f) => f === 'thumb' ? norm([.62, .78, .1]) : [0, 1, 0]);
  mesh.verts.forEach((v, i) => {
    const q = v.p; let nail = 0, red = 0, vein = 0;
    FINGERS.forEach((f, fi) => {
      const j1 = jpos[1 + fi * 3], j2 = jpos[2 + fi * 3], j3 = jpos[3 + fi * 3], d = norm(sub(j3, j2)), dz = dorsal[fi], dn = norm(sub(dz, d.map((c) => c * dot(dz, d)) as V3)), sd = cross(d, dn);
      const wTip = v.w.get(3 + fi * 3) ?? 0, r = sub(q, j3), along = dot(r, d), s = dot(r, sd), h = dot(r, dn), len = f === 'thumb' ? .030 : f === 'pinky' ? .021 : .025, wd = f === 'thumb' ? .0088 : f === 'pinky' ? .0058 : .0072;
      if (wTip > .35) {
        const a = along / len, e = Math.max(Math.abs(s) / wd, Math.abs(a - .66) / .34), mask = (1 - sm(.86, 1.04, e)) * sm(.0005, .003, h);
        nail = Math.max(nail, mask); const groove = Math.exp(-(((e - 1.08) / .1) ** 2)) * sm(.001, .003, h);
        v.p = add(v.p, dn, mask * .0006 - groove * .0007); red = Math.max(red, sm(.2, 1, a) * .8 * (1 - mask));
      }
      for (const [jp, amp] of [[j1, .0011], [j2, .0009], [j3, .0006]] as [V3, number][]) { const g = Math.hypot(...sub(q, jp)), k = Math.exp(-((g / .013) ** 2)) * sm(0, .004, dot(sub(q, jp), dn)); red = Math.max(red, k * .75); v.p = add(v.p, dn, k * amp * (.6 + .4 * Math.sin(along * 2600))); }
      if (f !== 'thumb') { const t = Math.min(1, Math.max(0, -q[2] / -j1[2])), lx = j1[0] * t * .95, dx = (q[0] - lx) / .0032, k = Math.exp(-dx * dx) * sm(.12, .35, t) * (1 - sm(.8, 1, t)) * sm(.2, .8, nrm0[i * 3 + 1]); v.p = add(v.p, [0, 1, 0], k * .0011); const vx = (q[0] - (j1[0] - .008) * t - Math.sin(t * 9 + fi) * .002) / .0021; vein = Math.max(vein, Math.exp(-vx * vx) * sm(.1, .3, t) * (1 - sm(.7, .95, t)) * sm(.3, .9, nrm0[i * 3 + 1])); }
    });
    const palm = sm(.2, -.7, nrm0[i * 3 + 1]), mott = .5 + .5 * Math.sin(q[0] * 310 + Math.sin(q[2] * 210)) * Math.sin(q[2] * 270 + 1.7);
    let c: V3 = [.56, .33, .235]; c = [c[0] * (1 + .05 * mott), c[1] * (1 + .03 * mott), c[2]];
    const mixc = (t: V3, k: number) => { c = [c[0] + (t[0] - c[0]) * k, c[1] + (t[1] - c[1]) * k, c[2] + (t[2] - c[2]) * k]; };
    mixc([.62, .29, .21], palm * .5); mixc([.60, .22, .16], red * .55); mixc([.40, .30, .27], vein * .35); mixc([.66, .43, .34], nail * .8);
    col.set([c[0], c[1], c[2], nail], i * 4);
  });

  const N = normals(mesh), pos = new Float32Array(n * 3), jo = new Uint8Array(n * 4), we = new Float32Array(n * 4);
  mesh.verts.forEach((v, i) => { pos.set(v.p, i * 3); const e = [...v.w].sort((a, b) => b[1] - a[1]).slice(0, 4), s = e.reduce((t, x) => t + x[1], 0); e.forEach(([j, w], k) => { jo[i * 4 + k] = j; we[i * 4 + k] = w / s; }); });
  const doc = new Document().setLogger(quiet), buf = doc.createBuffer(), acc = (a: any, type: any) => doc.createAccessor().setArray(a).setType(type).setBuffer(buf);
  const p = doc.createPrimitive().setAttribute('POSITION', acc(pos, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setAttribute('COLOR_0', acc(col, 'VEC4')).setAttribute('JOINTS_0', acc(jo, 'VEC4')).setAttribute('WEIGHTS_0', acc(we, 'VEC4')).setIndices(acc(new Uint32Array(mesh.tris), 'SCALAR')).setMaterial(doc.createMaterial('skin'));
  const scene = doc.createScene(), sk = doc.createSkin(), ibm = new Float32Array(16 * JOINTS.length);
  const joints = JOINTS.map((name, i) => {
    const par = i === 0 ? -1 : (i - 1) % 3 === 0 ? 0 : i - 1, at = par < 0 ? jpos[i] : sub(jpos[i], jpos[par]);
    ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -jpos[i][0], -jpos[i][1], -jpos[i][2], 1], i * 16);
    const nd = doc.createNode(name.replace('_l', '').replace('_0', '')).setTranslation(at);
    if (i > 0) { const fi = Math.floor((i - 1) / 3), d = norm(sub(jpos[3 + fi * 3], jpos[1 + fi * 3])), dn = dorsal[fi]; nd.setExtras({ axis: norm(cross(d, norm(sub(dn, d.map((c) => c * dot(dn, d)) as V3)))) }); } // turning about +axis lifts the finger
    return nd;
  });
  joints.forEach((nd, i) => { if (i === 0) scene.addChild(nd); else joints[(i - 1) % 3 === 0 ? 0 : i - 1].addChild(nd); sk.addJoint(nd); });
  sk.setInverseBindMatrices(acc(ibm, 'MAT4')).setSkeleton(joints[0]);
  scene.addChild(doc.createNode('Hand').setMesh(doc.createMesh('Hand').addPrimitive(p)).setSkin(sk));
  await doc.transform(prune({ keepLeaves: true, keepExtras: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8 }));
  console.log(`hand: ${tris.length / 3} -> ${mesh.tris.length / 3} triangles`);
  return doc;
}

function normals(m: { verts: HV[]; tris: number[] }): Float32Array {
  const N = new Float32Array(m.verts.length * 3);
  for (let t = 0; t < m.tris.length; t += 3) { const [a, b, c] = [m.tris[t], m.tris[t + 1], m.tris[t + 2]], f = cross(sub(m.verts[b].p, m.verts[a].p), sub(m.verts[c].p, m.verts[a].p)); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += f[k]; }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}

/** One step of Loop subdivision; skin weights follow the same stencil. */
function loop(m: { verts: HV[]; tris: number[] }): { verts: HV[]; tris: number[] } {
  const E = new Map<string, { a: number; b: number; o: number[]; i: number }>(), nb: Set<number>[] = m.verts.map(() => new Set()), edge = (a: number, b: number) => a < b ? `${a},${b}` : `${b},${a}`;
  for (let t = 0; t < m.tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.tris[t + k], b = m.tris[t + (k + 1) % 3], c = m.tris[t + (k + 2) % 3], e = edge(a, b); nb[a].add(b); nb[b].add(a); const x = E.get(e); if (x) x.o.push(c); else E.set(e, { a, b, o: [c], i: 0 }); }
  const mix = (parts: [number, number][]): HV => { const p: V3 = [0, 0, 0], w = new Map<number, number>(); for (const [i, s] of parts) { const v = m.verts[i]; for (let k = 0; k < 3; k++) p[k] += v.p[k] * s; for (const [j, x] of v.w) w.set(j, (w.get(j) ?? 0) + x * s); } return { p, w }; };
  const rim = new Map<number, number[]>(); for (const e of E.values()) if (e.o.length === 1) { rim.set(e.a, [...rim.get(e.a) ?? [], e.b]); rim.set(e.b, [...rim.get(e.b) ?? [], e.a]); }
  const out: HV[] = m.verts.map((_, i) => { const r = rim.get(i); if (r && r.length === 2) return mix([[i, .75], [r[0], .125], [r[1], .125]]); if (r) return mix([[i, 1]]); const k = nb[i].size, b = k === 3 ? 3 / 16 : 3 / (8 * k); return mix([[i, 1 - k * b], ...[...nb[i]].map((x) => [x, b] as [number, number])]); });
  for (const e of E.values()) { e.i = out.length; out.push(e.o.length === 2 ? mix([[e.a, .375], [e.b, .375], [e.o[0], .125], [e.o[1], .125]]) : mix([[e.a, .5], [e.b, .5]])); }
  const tris: number[] = [];
  for (let t = 0; t < m.tris.length; t += 3) { const [a, b, c] = [m.tris[t], m.tris[t + 1], m.tris[t + 2]], x = E.get(edge(a, b))!.i, y = E.get(edge(b, c))!.i, z = E.get(edge(c, a))!.i; tris.push(a, x, z, b, y, x, c, z, y, x, y, z); }
  return { verts: out, tris };
}

import { isMainThread } from 'node:worker_threads';
if (isMainThread && process.argv[1]?.endsWith('models.ts')) { const pool = new Pool(import.meta.url); await buildModels(pool); await pool.close(); }
