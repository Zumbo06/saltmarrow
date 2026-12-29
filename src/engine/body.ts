// The body of a creature: one skinned copy of a finished model, posed by clips with bends laid on top, hit limb by limb, and
// able to lose pieces. It knows nothing about what the creature wants.
import * as THREE from 'three/webgpu';
import { copy, Poser, type ActorModel } from './actor.ts';

export interface Hit { t: number; region: string; bone: string }
/** Bones that can touch the floor when it falls, and how thick the body is there. */
export type Feet = Record<string, number>;
export class Body {
  root: THREE.Object3D; pose: Poser; model: ActorModel; /** pieces that can come off */ loose = new Map<string, THREE.SkinnedMesh>(); /** lifts the whole pose so that its lowest point lies on the floor */ rise = 0;
  private bones = new Map<string, THREE.Object3D>(); private high: THREE.Object3D[] = []; private low: THREE.Object3D[] = []; private feet: [THREE.Object3D, number][];
  constructor(model: ActorModel, feet: Feet) {
    this.model = model; this.root = copy(model); this.pose = new Poser(this.root, model.clips); this.root.traverse((o) => { if ((o as THREE.Bone).isBone) this.bones.set(o.name, o); });
    this.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) return; const n = m.name + ' ' + (m.parent?.name ?? ''), off = /loose-(\w+)/.exec(n); if (off) { this.loose.set(off[1], m); return; } (n.includes('_low') ? this.low : this.high).push(m); }); this.near(true); this.feet = Object.entries(feet).map(([n, r]) => [this.bone(n), r]);
  }
  /** Leaves only the meshes with (or without) this in their name; the others never show again. */
  keep(rx: RegExp, yes = true) { for (const l of ['high', 'low'] as const) this[l] = this[l].filter((o) => { if (rx.test(o.name + ' ' + o.parent?.name) === yes) return true; o.visible = false; return false; }); }
  /** Makes a part of the model something that can come off. */
  loosen(name: string) { const at = (o: THREE.Object3D) => (o.name + ' ' + o.parent?.name).includes(name); for (const o of this.low) if (at(o)) o.visible = false; const m = this.high.find(at); this.low = this.low.filter((o) => !at(o)); this.high = this.high.filter((o) => !at(o)); if (m) { m.visible = true; this.loose.set(name, m as THREE.SkinnedMesh); } }
  /** Limbs that bullets pass by. */ ignore: ((region: string, bone: string) => boolean) | null = null;
  /** Every bone of this body. */ get skeleton() { return [...this.bones.values()]; }
  bone(n: string) { const b = this.bones.get(n); if (!b) throw new Error(`${this.model.name} has no bone ${n}`); return b; }
  has(n: string) { return this.bones.has(n); }
  at(n: string, out: THREE.Vector3) { return out.setFromMatrixPosition(this.bone(n).matrixWorld); }
  /** The full model close to the lens, the light one further away. */
  near(yes: boolean) { for (const o of this.high) o.visible = yes; for (const o of this.low) o.visible = !yes; }
  /** Turns a bone and all that hangs on it about an axis of the whole body: x to its left, y up, z forward. */
  bend(name: string, x: number, y: number, z: number) {
    const a = Math.hypot(x, y, z); if (a < 1e-4) return; const b = this.bone(name); _q.identity(); for (let p = b.parent; p && p !== this.root; p = p.parent) _q.premultiply(p.quaternion);
    _r.setFromAxisAngle(_v.set(x / a, y / a, z / a).applyQuaternion(_i.copy(_q).invert()), a); b.quaternion.premultiply(_r);
  }
  /** Moves a bone along the axes of the whole body. */
  move(name: string, x: number, y: number, z: number) { const b = this.bone(name); _q.identity(); for (let p = b.parent; p && p !== this.root; p = p.parent) _q.premultiply(p.quaternion); b.position.add(_v.set(x, y, z).applyQuaternion(_q.invert())); }
  /** Puts the finished pose into the world: feet at `p`, with the lowest bone on the floor there. */
  place(p: THREE.Vector3, q: THREE.Quaternion, settle: boolean) { const o = this.root; o.quaternion.copy(q); o.position.copy(p); o.updateMatrixWorld(true); if (!settle) return; let lo = 1e9; for (const [b, r] of this.feet) lo = Math.min(lo, b.matrixWorld.elements[13] - r); this.rise = p.y - lo; o.position.y += this.rise; o.updateMatrixWorld(true); }
  /** The first limb on a line. `from` and `dir` are in the world, and the limbs stand where the last pose put them. */
  hit(from: THREE.Vector3, dir: THREE.Vector3, max: number, reach = 1.7): Hit | null {
    const mid = this.at(this.centre, _c), along = _d.copy(mid).sub(from).dot(dir); if (along < -reach || along > max + reach || _d.copy(from).addScaledVector(dir, along).distanceTo(mid) > reach) return null; let best: Hit | null = null;
    for (const l of this.model.limbs) { if (this.ignore?.(l.region, l.bone)) continue; const m = _m.copy(this.bone(l.bone).matrixWorld).invert(), h = l.bvh.raycastFirst(_ray.set(_a.copy(from).applyMatrix4(m), _b.copy(dir).transformDirection(m)), THREE.DoubleSide, 0, best?.t ?? max); if (h && h.distance < (best?.t ?? max)) best = { t: h.distance, region: l.region, bone: l.bone }; }
    return best;
  }
  /** Bone in the middle of the body. */ centre = 'pelvis';
  /** Takes a piece off and hands it over as a solid thing in the shape and place it has right now, standing round its own middle. */
  detach(name: string): THREE.Mesh | null {
    const m = this.loose.get(name); if (!m || !m.visible) return null; m.visible = false; const g = m.geometry, n = g.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), box = new THREE.Box3(), N = g.attributes.normal, S = g.attributes.skinIndex, W = g.attributes.skinWeight, sum = new THREE.Matrix4(); this.root.updateMatrixWorld(true);
    for (let i = 0; i < n; i++) { m.getVertexPosition(i, _a); _a.applyMatrix4(m.matrixWorld).toArray(pos, i * 3); box.expandByPoint(_a); let b = 0; for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k; const j = S.getComponent(i, b); sum.multiplyMatrices(m.skeleton.bones[j].matrixWorld, m.skeleton.boneInverses[j]); _a.fromBufferAttribute(N, i).transformDirection(sum).toArray(nor, i * 3); }
    const c = box.getCenter(new THREE.Vector3()); for (let i = 0; i < n; i++) { pos[i * 3] -= c.x; pos[i * 3 + 1] -= c.y; pos[i * 3 + 2] -= c.z; } const out = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) if (!k.startsWith('skin')) out.setAttribute(k, a); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(g.index); const o = new THREE.Mesh(out, m.material); o.position.copy(c); o.castShadow = true; o.name = name; o.userData.size = box.getSize(new THREE.Vector3()); return o;
  }
}
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _i = new THREE.Quaternion(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _ray = new THREE.Ray();
