// What a bullet can do to a creature, prepared once: pieces that can come off get a mesh of their own on the same bones, and
// every limb gets a plain shape for the bullets to hit, in the space of its bone. src/engine/creature.ts reads both.
import type { Document, Primitive } from '@gltf-transform/core';
import { simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';

type Box = [number, number, number, number, number, number];
/** First match wins. `box` limits a shape to one part of the model; `solid` replaces what is in there by that box, so that nothing slips between rods. */
interface Limb { region: string; bones: RegExp; box?: Box; solid?: true }
/** A piece is everything that hangs together; it belongs to the bone that moves most of it. */
interface Piece { tris: number[]; bone: string; box: Box }
interface Plan { limbs: Limb[]; loose?: Record<string, (p: Piece) => boolean> }

const width = (p: Piece) => Math.max(Math.abs(p.box[0]), Math.abs(p.box[3])), side = (p: Piece) => (p.box[0] + p.box[3]) / 2;
const servant = (wig: boolean): Plan => ({
  limbs: [
    { region: 'governor', bones: /^governor$/, solid: true }, { region: 'head', bones: /^(head|neck_01)$/ }, { region: 'forearm', bones: /^(lowerarm|hand)_r$/ }, { region: 'arm', bones: /^(upperarm|lowerarm|hand)_[lr]$/ },
    { region: 'legL', bones: /^(thigh|calf|foot|ball)_l$/ }, { region: 'legR', bones: /^(thigh|calf|foot|ball)_r$/ }, { region: 'body', bones: /./ },
  ],
  loose: {
    ...wig && { Wig: (p: Piece) => p.bone === 'head' && p.tris.length < 2000 && (p.box[4] > 1.795 || p.box[1] > 1.56 && p.box[5] < .06 && width(p) > .045) },
    BallL: (p) => p.bone === 'governor' && side(p) > .012, BallR: (p) => p.bone === 'governor' && side(p) < -.012,
  },
});
const PLANS: Record<string, Plan> = {
  footman: servant(true), guest: servant(false),
  hound: { limbs: [
    { region: 'plate', bones: /^head$/, box: [-.066, .862, .655, .066, .985, .757], solid: true }, { region: 'lung', bones: /^bellows$/, box: [.1, .575, -.065, .222, .755, .135], solid: true },
    { region: 'jaws', bones: /^(head|jaw_[lr])$/ }, { region: 'jaws', bones: /^neck$/, box: [-1, 0, 0, 1, .74, 2] }, { region: 'foreleg', bones: /^(forearm|forepaw)_/ }, { region: 'hind', bones: /^(thigh|shin|hock|hindpaw)_/ }, { region: 'body', bones: /./ },
  ] },
  groom: { limbs: [
    { region: 'canister', bones: /^spine_01$/, box: [-.35, 1.135, -.2, -.18, 1.365, .155], solid: true }, { region: 'spine', bones: /^(pelvis|spine_0[12])$/, box: [-.05, 1.455, -.66, .05, 1.62, .4], solid: true },
    { region: 'man', bones: /^(mneck|mhead)$/ }, { region: 'horse', bones: /^(hhead|hjaw|hneck_02)$/ }, { region: 'armL', bones: /^m(upperarm|lowerarm|hand|fing)\w*_l$/ }, { region: 'armR', bones: /^m(upperarm|lowerarm|hand|fing)\w*_r$/ }, { region: 'hands', bones: /^h(cannon|hand|fing)/ }, { region: 'body', bones: /./ },
  ] },
  household: { limbs: [
    { region: 'governor', bones: /^governor[123]$/, solid: true }, { region: 'arm', bones: /^arm\d/ }, { region: 'orrin', bones: /^orrin/ }, { region: 'iron', bones: /^yoke/ }, { region: 'flesh', bones: /./ },
  ] },
};
export const planFor = (name: string): Plan | undefined => PLANS[name.startsWith('guest_') ? 'guest' : name];

/** Bone that has the most say over a vertex. */
function owner(p: Primitive, joints: string[]) { const J = p.getAttribute('JOINTS_0')!, W = p.getAttribute('WEIGHTS_0')!, j: number[] = [], w: number[] = []; return (v: number) => { J.getElement(v, j); W.getElement(v, w); let b = 0; for (let k = 1; k < 4; k++) if (w[k] > w[b]) b = k; return joints[j[b]]; }; }
function pieces(p: Primitive, joints: string[]): Piece[] {
  const P = p.getAttribute('POSITION')!, I = p.getIndices()!, own = owner(p, joints), id = new Map<string, number>(), up: number[] = [], w: number[] = [], e: number[] = [], find = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < P.getCount(); i++) { const k = P.getElement(i, e).map((c) => Math.round(c * 1e4)).join(); let v = id.get(k); if (v === undefined) { v = up.length; id.set(k, v); up.push(v); } w[i] = v; }
  for (let t = 0; t < I.getCount(); t += 3) for (const o of [1, 2]) { const a = find(w[I.getScalar(t)]), b = find(w[I.getScalar(t + o)]); if (a !== b) up[a] = b; }
  const all = new Map<number, Piece & { votes: Map<string, number> }>(); for (let t = 0; t < I.getCount(); t += 3) {
    const k = find(w[I.getScalar(t)]); let q = all.get(k); if (!q) all.set(k, q = { tris: [], bone: '', box: [9, 9, 9, -9, -9, -9], votes: new Map() }); q.tris.push(t);
    for (let o = 0; o < 3; o++) { const v = I.getScalar(t + o), b = own(v); q.votes.set(b, (q.votes.get(b) ?? 0) + 1); P.getElement(v, e); for (let c = 0; c < 3; c++) { q.box[c] = Math.min(q.box[c], e[c]); q.box[c + 3] = Math.max(q.box[c + 3], e[c]); } }
  }
  for (const q of all.values()) q.bone = [...q.votes].sort((a, b) => b[1] - a[1])[0][0]; return [...all.values()];
}
const indices = (doc: Document, p: Primitive, tris: number[]) => { const I = p.getIndices()!, a = new Uint32Array(tris.length * 3); tris.forEach((t, i) => { for (let o = 0; o < 3; o++) a[i * 3 + o] = I.getScalar(t + o); }); return doc.createAccessor().setType('SCALAR').setArray(a).setBuffer(doc.getRoot().listBuffers()[0]); };

/** Gives every loose piece a node `loose-…` of its own on the same bones. */
export function cutLoose(doc: Document, plan: Plan) {
  for (const node of doc.getRoot().listNodes()) { const skin = node.getSkin(), mesh = node.getMesh(); if (!skin || !mesh) continue; const joints = skin.listJoints().map((j) => j.getName());
    for (const p of mesh.listPrimitives()) { const all = pieces(p, joints), gone = new Set<Piece>(); for (const [name, is] of Object.entries(plan.loose ?? {})) { const mine = all.filter(is); if (!mine.length) continue; for (const m of mine) gone.add(m); const q = p.clone().setIndices(indices(doc, p, mine.flatMap((m) => m.tris))), n = doc.createNode('loose-' + name).setMesh(doc.createMesh('loose-' + name).addPrimitive(q)).setSkin(skin); (node.getParentNode() ?? doc.getRoot().getDefaultScene()!).addChild(n); } if (gone.size) p.setIndices(indices(doc, p, all.filter((x) => !gone.has(x)).flatMap((x) => x.tris))); }
  }
}
/** Adds a node `hit-region-bone` for every limb. Fingers count as part of their hand. */
export function hitShapes(doc: Document, plan: Plan) {
  const root = doc.getRoot(), scene = root.getDefaultScene()!, buffer = root.listBuffers()[0], found = new Map<string, { limb: Limb; bone: string; pos: number[]; rest: Matrix4 }>(), seen = new Set<Limb>(), e: number[] = [], c = new Vector3(), v = [new Vector3(), new Vector3(), new Vector3()];
  for (const node of root.listNodes()) { const skin = node.getSkin(), mesh = node.getMesh(); if (!skin || !mesh || node.getName().endsWith('_low')) continue; const joints = skin.listJoints().map((j) => j.getName()), bind = skin.getInverseBindMatrices()!;
    for (const p of mesh.listPrimitives()) { const P = p.getAttribute('POSITION')!, I = p.getIndices()!, own = owner(p, joints);
      for (let t = 0; t < I.getCount(); t += 3) {
        for (let o = 0; o < 3; o++) v[o].fromArray(P.getElement(I.getScalar(t + o), e)); c.copy(v[0]).add(v[1]).add(v[2]).divideScalar(3); const bone = own(I.getScalar(t)).replace(/^[a-z]+_0\d_([lr])$/, 'hand_$1'), limb = plan.limbs.find((l) => l.bones.test(bone) && (!l.box || c.x > l.box[0] && c.y > l.box[1] && c.z > l.box[2] && c.x < l.box[3] && c.y < l.box[4] && c.z < l.box[5])); if (!limb) continue; seen.add(limb);
        const key = `hit-${limb.region}-${bone}`; let f = found.get(key); if (!f) found.set(key, f = { limb, bone, pos: [], rest: new Matrix4().fromArray(bind.getElement(joints.indexOf(bone), [])) }); for (const q of v) f.pos.push(q.x, q.y, q.z);
      }
    }
  }
  for (const [name, f] of found) {
    const lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9), q = new Vector3(); let pos = f.pos, idx: number[] | null = null; if (pos.length < 27 && !f.limb.solid) continue;
    if (f.limb.solid) { for (let i = 0; i < pos.length; i += 3) { q.fromArray(pos, i); lo.min(q); hi.max(q); } lo.subScalar(.008); hi.addScalar(.008); pos = []; for (let i = 0; i < 8; i++) pos.push(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z); idx = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]; }
    const out = new Float32Array(pos.length); for (let i = 0; i < pos.length; i += 3) q.fromArray(pos, i).applyMatrix4(f.rest).toArray(out, i);
    const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(buffer)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx ?? Array.from({ length: pos.length / 3 }, (_, i) => i))).setBuffer(buffer));
    if (!idx) { weldPrimitive(prim); const n = prim.getIndices()!.getCount() / 3; if (n > 160) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: Math.max(.04, 160 / n), error: .03 }); }
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  }
  for (const l of plan.limbs) if (!seen.has(l)) throw new Error(`nothing of the model is ${l.region} (${l.bones})`); return [...found.keys()];
}
