// Things that come off creatures: they fall, bounce, roll and stay.
import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as THREE from 'three/webgpu';
import type { RoomId } from '../data/house.ts';
import { DEBRIS, DOOR, groups, STATIC } from '../engine/physics.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

interface Piece { o: THREE.Mesh; lit: Lit; body: RAPIER.RigidBody | null; kind: 'wig' | 'ball' | 'stone' | 'brass'; fast: number; rest: number }
const MAX = 44;
export class Debris {
  private g: Game; private all: Piece[] = [];
  constructor(g: Game) { this.g = g; }
  drop(o: THREE.Mesh, room: RoomId, v: THREE.Vector3, kind: Piece['kind']) {
    const s = o.userData.size as THREE.Vector3, w = this.g.p.phys.world, body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.position.x, o.position.y, o.position.z).setLinvel(v.x, v.y, v.z).setAngvel({ x: Math.random() * 12 - 6, y: Math.random() * 8 - 4, z: Math.random() * 12 - 6 }).setCcdEnabled(true).setAngularDamping(kind === 'wig' ? 4 : .6).setLinearDamping(kind === 'wig' ? .8 : .1));
    w.createCollider((kind === 'ball' ? RAPIER.ColliderDesc.ball(.03) : RAPIER.ColliderDesc.cuboid(s.x * .42, s.y * .4, s.z * .42)).setRestitution(kind === 'ball' ? .5 : .05).setFriction(kind === 'ball' ? .5 : 1).setCollisionGroups(groups(DEBRIS, STATIC | DOOR)), body); this.all.push({ o, lit: this.g.actors.add(o, room, .05), body, kind, fast: v.length(), rest: 0 }); if (this.all.length > MAX) this.take(this.all.shift()!);
  }
  private take(p: Piece) { if (p.body) this.g.p.phys.world.removeRigidBody(p.body); this.g.actors.remove(p.lit); if (p.kind !== 'stone') p.o.geometry.dispose(); /* the stones share theirs */ }
  clear() { for (const p of this.all) this.take(p); this.all.length = 0; }
  update(dt: number) {
    for (const p of this.all) { if (!p.body) continue; const t = p.body.translation(), r = p.body.rotation(), v = p.body.linvel(), fast = Math.hypot(v.x, v.y, v.z); p.o.position.set(t.x, t.y, t.z); p.o.quaternion.set(r.x, r.y, r.z, r.w); if (p.fast - fast > .7) this.g.onSound(p.kind === 'wig' ? 'wig' : p.kind === 'stone' ? 'stone' : 'ball', p.o.position, Math.min(1, (p.fast - fast) / 4)); p.fast = fast; p.rest = fast < .05 ? p.rest + dt : 0; if (p.rest > .6 || t.y < -30) { this.g.p.phys.world.removeRigidBody(p.body); p.body = null; } }
  }
}
