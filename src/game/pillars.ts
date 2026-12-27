// The three pillars of the shaft. An arm that sweeps the walkway stops at them; the Household itself goes straight through.
import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as THREE from 'three/webgpu';
import { mx_noise_float, positionLocal, vec3 } from 'three/tsl';
import { WELL, wellAt } from '../data/house.ts';
import { ActorMaterial } from '../engine/material.ts';
import { groups, STATIC } from '../engine/physics.ts';
import { prop, type Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

const STUMP = 1.5, TOP = 9, HALF = .62, rad = Math.PI / 180;
interface Pillar { a: number; at: THREE.Vector3; yaw: number; whole: Lit; stump: Lit; top: Lit; col: RAPIER.Collider | null }
export class Pillars {
  all: Pillar[]; private g: Game; private stones: THREE.Mesh[];
  constructor(g: Game) {
    this.g = g; const m = new ActorMaterial(g.p.house.shared.reflections, { roughness: .92, metalness: 0 }), n = mx_noise_float(positionLocal.mul(9)).mul(.5).add(.5); m.colorNode = vec3(.17, .165, .15).mul(n.mul(.7).add(.5)) as never; m.name = 'rubble';
    this.stones = [.34, .24, .16].map((r, i) => { const o = new THREE.IcosahedronGeometry(r, 1), p = o.attributes.position; for (let j = 0; j < p.count; j++) { const k = .74 + .34 * Math.abs(Math.sin(p.getX(j) * 41 + i) * Math.cos(p.getY(j) * 37 + p.getZ(j) * 29)); p.setXYZ(j, p.getX(j) * k * 1.25, p.getY(j) * k * .8, p.getZ(j) * k); } o.computeVertexNormals(); return new THREE.Mesh(o, m); });
    this.all = WELL.pillars.map((d) => { const at = new THREE.Vector3(...wellAt(d, WELL.pillarRadius)), yaw = Math.PI + d * rad, make = (n: string, lift: number) => { const o = prop(g.p.house, n); o.position.copy(at); o.rotation.y = yaw; return g.actors.add(o, 'well', lift); }; return { a: d * rad, at, yaw, whole: make('pillar', 2.4), stump: make('pillar_stump', 1.2), top: make('pillar_top', 7.6), col: null }; }); this.reset();
  }
  reset() { for (const p of this.all) { this.show(p, true); if (p.col) continue; const w = this.g.p.phys, h = (TOP - STUMP) / 2; p.col = w.world.createCollider(RAPIER.ColliderDesc.cuboid(HALF, h, HALF).setTranslation(p.at.x, p.at.y + STUMP + h, p.at.z).setRotation(_q.setFromAxisAngle(_up, p.yaw)).setCollisionGroups(groups(STATIC, 0xffff))); w.surface.set(p.col.handle, 0); } }
  private show(p: Pillar, whole: boolean) { p.whole.root.userData.hidden = !whole; p.stump.root.userData.hidden = p.top.root.userData.hidden = whole; }
  /** Breaks it: the stump stays, the top hangs from the roof, and what was between flies the way it was hit. */
  smash(p: Pillar, dir: THREE.Vector3) {
    if (!p.col) return; const g = this.g; g.p.phys.surface.delete(p.col.handle); g.p.phys.world.removeCollider(p.col, false); p.col = null; this.show(p, false);
    for (let i = 0; i < 9; i++) { const s = this.stones[i % 3], o = new THREE.Mesh(s.geometry, s.material), a = Math.random() * 6.283, r = .15 + Math.random() * .4; o.position.set(p.at.x + Math.cos(a) * r, p.at.y + 1.9 + i * .42, p.at.z + Math.sin(a) * r); o.castShadow = o.receiveShadow = true; o.userData.size = new THREE.Vector3(1, 1, 1).multiplyScalar([.6, .42, .28][i % 3]); g.foes.debris.drop(o, 'well', new THREE.Vector3(dir.x * (1.5 + Math.random() * 3) + Math.random() - .5, Math.random() * 1.6, dir.z * (1.5 + Math.random() * 3) + Math.random() - .5), 'stone'); }
    for (let i = 0; i < 7; i++) g.effects.puff('dust', _a.copy(p.at).setY(p.at.y + .8 + i * .55), dir, 5, 1, 3.2, 'well'); g.onSound('pillar', p.at.clone().setY(p.at.y + 1.5), 1); const d = g.player.feet.distanceTo(p.at); g.p.witness.shake(Math.min(.7, 2.4 / Math.max(2, d))); if (d < 4) g.glass.splash('salt', 4, .8);
  }
}
const _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
