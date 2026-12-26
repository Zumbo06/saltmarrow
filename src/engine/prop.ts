// A movable object cut from the shared props buffer. It always takes its light from the room it is in.
import * as THREE from 'three/webgpu';
import type { House } from './house.ts';
import type { ProbeData } from './material.ts';
import type { RoomId } from '../data/house.ts';

export const newProbe = (): ProbeData => ({ r: new THREE.Vector4(), g: new THREE.Vector4(), b: new THREE.Vector4() });
export interface Lit { room: RoomId; probe: ProbeData; root: THREE.Object3D; meshes: THREE.Mesh[]; /** point the light is read at, above the origin */ lift: number; fixed?: boolean }
/** Keeps every moving object lit and hidden together with its room. */
export class Actors {
  house: House; list = new Set<Lit>(); group = new THREE.Group(); constructor(h: House) { this.house = h; }
  add(root: THREE.Object3D, room: RoomId, lift = .1): Lit { const l: Lit = { room, probe: newProbe(), root, meshes: [], lift }; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) l.meshes.push(o as THREE.Mesh); }); for (const m of l.meshes) { m.userData.probe = l.probe; } this.list.add(l); if (!root.parent) this.group.add(root); this.enter(l, room); return l; }
  enter(l: Lit, room: RoomId) { l.room = room; for (const m of l.meshes) m.userData.room = this.house.rooms.get(room)!.data; }
  remove(l: Lit) { this.list.delete(l); l.root.removeFromParent(); }
  update(storm: number, also?: (l: Lit) => boolean) { for (const l of this.list) { const show = this.house.rooms.get(l.room)!.visible || !!also?.(l); l.root.visible = show && !l.root.userData.hidden; if (!show) continue; l.root.getWorldPosition(_p); _p.y += l.lift; this.house.probe(_p, l.room, l.probe, storm); } }
}
const _p = new THREE.Vector3();
export function prop(h: House, name: string): THREE.Object3D {
  const r = h.index.props.ranges![name]; if (!r) throw new Error('no prop ' + name); const src = h.props, g = new THREE.BufferGeometry(); g.setIndex(src.index); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setDrawRange(r[0], r[1]);
  const p = h.index.props, m = new THREE.Mesh(g, h.propMaterial), i = src.index!.array as Uint32Array, pos = src.attributes.position.array as Uint16Array, lo = [1, 1, 1], hi = [0, 0, 0]; for (let t = r[0]; t < r[0] + r[1]; t++) for (let c = 0; c < 3; c++) { const v = pos[i[t] * 4 + c] / 65535; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  m.position.fromArray(p.min); m.scale.setScalar(p.scale); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.name = name; const o = new THREE.Object3D(); o.name = name; o.add(m); return o;
}
