// Rapier world: the house is boxes and ramps, the player a capsule, doors move as kinematic boxes.
import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as THREE from 'three/webgpu';
import type { HouseIndex } from './house.ts';
import { ROOMS, type RoomId } from '../data/house.ts';
import { PLAYER as SELF } from '../data/balance.ts';

export const SOUND = ['stone', 'wood', 'metal', 'soft', 'glass', 'flesh', 'soil'] as const;
// collision groups: member bits in the upper half, filter bits in the lower
export const STATIC = 1, DOOR = 2, PLAYER = 4, ENEMY = 8, DEBRIS = 16, WINDOW = 32;
/** Gap kept between the capsule and everything else; tallest step; how far the feet reach down to stay on a slope; steepest floor (its normal's y). */
const SKIN = .012, STEP = .34, SNAP = .36, FLOOR = .58;
export const groups = (is: number, hits: number) => (is << 16 | hits) >>> 0;

export class Physics {
  world!: RAPIER.World; body!: RAPIER.RigidBody; capsule!: RAPIER.Collider; /** the lift cabin: the only floor that moves */ cabin!: RAPIER.RigidBody; private onFloor = true; surface = new Map<number, number>(); radius = .27; half = SELF.tall.stand / 2 - .27; private ray!: RAPIER.Ray; private acc = 0; /** her outline for the sweeps. The one a collider hands out keeps the height it had when it was first asked for */ private outline!: RAPIER.Capsule;
  async load(index: HouseIndex) {
    await RAPIER.init(); this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.cabin = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    for (const r of ROOMS) for (const c of index.rooms[r.id as RoomId].colliders) { const glass = c[10] === 4, d = RAPIER.ColliderDesc.cuboid(c[3], c[4], c[5]).setTranslation(c[0], c[1], c[2]).setRotation({ x: c[6], y: c[7], z: c[8], w: c[9] }).setFriction(.8).setCollisionGroups(groups(glass ? WINDOW : STATIC, 0xffff)); this.surface.set((c[11] ? this.world.createCollider(d, this.cabin) : this.world.createCollider(d)).handle, c[10]); }
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); this.capsule = this.world.createCollider(RAPIER.ColliderDesc.capsule(this.half, this.radius).setCollisionGroups(groups(PLAYER, STATIC | DOOR | ENEMY | WINDOW)), this.body); this.outline = new RAPIER.Capsule(this.half, this.radius);
    this.world.step();
  }
  /** Feet position. */
  place(p: THREE.Vector3) { this.onFloor = true; const y = p.y + this.half + this.radius + .02; this.body.setTranslation({ x: p.x, y, z: p.z }, true); this.body.setNextKinematicTranslation({ x: p.x, y, z: p.z }); this.world.propagateModifiedBodyPositionsToColliders(); }
  lowerCabin(y: number, now = false) { if (now) this.cabin.setTranslation({ x: 0, y, z: 0 }, true); this.cabin.setNextKinematicTranslation({ x: 0, y, z: 0 }); if (now) this.world.propagateModifiedBodyPositionsToColliders(); }
  crouch(on: boolean): boolean { const h = (on ? SELF.tall.crouch : SELF.tall.stand) / 2 - this.radius; if (Math.abs(h - this.half) < .01) return on; if (!on) { const t = this.body.translation(), hit = this.cast(new THREE.Vector3(t.x, t.y, t.z), _up, SELF.tall.stand - SELF.tall.crouch / 2 - .02, STATIC | DOOR); if (hit) return true; } const t = this.body.translation(), dy = h - this.half; this.half = h; this.capsule.setHalfHeight(h); this.outline = new RAPIER.Capsule(h, this.radius); this.body.setTranslation({ x: t.x, y: t.y + dy, z: t.z }, true); return on; }
  /** Moves the capsule and returns whether it stands on something. `out` is what it really travelled.
   *  Slides along walls, follows slopes, climbs steps and stays on the floor when walking down. */
  move(d: THREE.Vector3, out: THREE.Vector3): boolean {
    const t = this.body.translation(), p = _p.set(t.x, t.y, t.z), want = Math.hypot(d.x, d.z);
    if (want > 1e-6) { this.slide(p, d.x, d.z); if (this.onFloor && (p.x - t.x) * d.x + (p.z - t.z) * d.z < want * want * .55 && this.canStep(t, d.x / want, d.z / want)) { const q = _q.set(t.x, t.y + this.sweep(t, 0, STEP, 0) - .001, t.z); this.slide(q, d.x, d.z); q.y -= Math.max(0, this.sweep(q, 0, -(q.y - t.y + SKIN), 0) - SKIN); if ((q.x - t.x) * d.x + (q.z - t.z) * d.z > (p.x - t.x) * d.x + (p.z - t.z) * d.z) p.copy(q); } }
    const drop = this.onFloor && d.y <= 0 ? SNAP : Math.max(0, -d.y); if (d.y > 0) p.y += Math.max(0, this.sweep(p, 0, d.y + SKIN, 0) - SKIN);
    else { const gap = this.sweep(p, 0, -(drop + SKIN), 0); if (gap < drop + SKIN - 1e-6) { p.y -= gap - SKIN; this.onFloor = true; } else { p.y += d.y; this.onFloor = false; } }
    out.set(p.x - t.x, p.y - t.y, p.z - t.z); this.body.setNextKinematicTranslation(p); return this.onFloor;
  }
  /** How far the capsule can go from `p` along a vector before it touches something; the normal of what it touched is left in `_n`. */
  private sweep(p: { x: number; y: number; z: number }, x: number, y: number, z: number): number { const len = Math.hypot(x, y, z); if (len < 1e-9) return 0; const h = this.world.castShape(p, _rot, { x: x / len, y: y / len, z: z / len }, this.outline, 0, len, false, undefined, groups(PLAYER, STATIC | DOOR | ENEMY | WINDOW), this.capsule); if (!h) return len; _n.set(-h.normal2.x, -h.normal2.y, -h.normal2.z); return h.time_of_impact; }
  private slide(p: THREE.Vector3, x: number, z: number) {
    let gx = 0, gz = 0, wx = 0, wz = 0, walls = 0; // slope under the feet as rise per metre, and the wall touched before
    for (let i = 0; i < 5; i++) {
      const y = gx * x + gz * z, len = Math.hypot(x, y, z); if (len < 1e-6) return; const go = this.sweep(p, x / len * (len + SKIN * 3), y / len * (len + SKIN * 3), z / len * (len + SKIN * 3)); if (go >= len + SKIN * 3 - 1e-6) { p.x += x; p.y += y; p.z += z; return; }
      const cos = Math.max(.25, -(x * _n.x + y * _n.y + z * _n.z) / len), run = Math.min(len, Math.max(0, go - SKIN / cos)); p.x += x / len * run; p.y += y / len * run; p.z += z / len * run; if (run >= len) return; const left = 1 - run / len; x *= left; z *= left;
      if (_n.y > FLOOR) { gx = -_n.x / _n.y; gz = -_n.z / _n.y; continue; }
      const f = Math.hypot(_n.x, _n.z); if (f < 1e-4) return; const nx = _n.x / f, nz = _n.z / f, into = x * nx + z * nz; if (into < 0) { x -= nx * into; z -= nz * into; } if (walls++ && x * wx + z * wz < -1e-7) return; wx = nx; wz = nz;
    }
  }
  /** Is there a step in front of the feet that is low enough, with room to stand on it? */
  private canStep(t: { x: number; y: number; z: number }, x: number, z: number): boolean { const up = this.sweep(t, 0, STEP, 0) - .001; if (up < .05) return false; const q = _s.set(t.x, t.y + up, t.z); this.slide(q, x * .22, z * .22); if ((q.x - t.x) * x + (q.z - t.z) * z < .1) return false; return q.y - t.y - this.sweep(q, 0, -(q.y - t.y), 0) > .01; }
  feet(out: THREE.Vector3) { const t = this.body.translation(); return out.set(t.x, t.y - this.half - this.radius - SKIN, t.z); }
  step(dt: number) { this.acc = Math.min(this.acc + dt, .1); this.world.timestep = Math.min(1 / 30, Math.max(1 / 240, dt)); this.world.step(); }
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, mask = STATIC | DOOR, normal?: THREE.Vector3): { t: number; surface: number; handle: number } | null { const r = this.ray; r.origin = { x: o.x, y: o.y, z: o.z }; r.dir = { x: d.x, y: d.y, z: d.z }; const h = this.world.castRayAndGetNormal(r, max, true, undefined, groups(0xffff, mask)); if (!h) return null; if (normal) normal.set(h.normal.x, h.normal.y, h.normal.z); return { t: h.timeOfImpact, surface: this.surface.get(h.collider.handle) ?? 0, handle: h.collider.handle }; }
  /** What Ines runs into when a creature stands in her way. */
  creature(radius: number, half: number) { const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); this.world.createCollider(RAPIER.ColliderDesc.capsule(half, radius).setCollisionGroups(groups(ENEMY, PLAYER)), b); const lift = half + radius; return { move: (p: THREE.Vector3, now: boolean) => { const t = { x: p.x, y: p.y + lift, z: p.z }; if (now) b.setTranslation(t, true); b.setNextKinematicTranslation(t); }, remove: () => this.world.removeRigidBody(b) }; }
  /** Door leaf: a kinematic box that follows its mesh. */
  leaf(w: number, h: number, t: number, surface = 1) { const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), c = this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, t / 2).setTranslation(w / 2, h / 2, 0).setCollisionGroups(groups(DOOR, 0xffff)), b); this.surface.set(c.handle, surface); return { body: b, collider: c }; }
}
const _up = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _rot = { x: 0, y: 0, z: 0, w: 1 };
