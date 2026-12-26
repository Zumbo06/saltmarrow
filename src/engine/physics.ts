// Rapier world: the house is boxes and ramps, the player a capsule, doors move as kinematic boxes.
import RAPIER from '@dimforge/rapier3d-simd-compat';
import * as THREE from 'three/webgpu';
import type { HouseIndex } from './house.ts';
import { ROOMS, type RoomId } from '../data/house.ts';

export const SOUND = ['stone', 'wood', 'metal', 'soft', 'glass', 'flesh', 'soil'] as const;
// collision groups: member bits in the upper half, filter bits in the lower
export const STATIC = 1, DOOR = 2, PLAYER = 4, ENEMY = 8, DEBRIS = 16, WINDOW = 32;
export const groups = (is: number, hits: number) => (is << 16 | hits) >>> 0;

export class Physics {
  world!: RAPIER.World; body!: RAPIER.RigidBody; capsule!: RAPIER.Collider; walker!: RAPIER.KinematicCharacterController; surface = new Map<number, number>(); radius = .27; half = .55; private ray!: RAPIER.Ray; private acc = 0;
  async load(index: HouseIndex) {
    await RAPIER.init(); this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    for (const r of ROOMS) for (const c of index.rooms[r.id as RoomId].colliders) { const glass = c[10] === 4, d = RAPIER.ColliderDesc.cuboid(c[3], c[4], c[5]).setTranslation(c[0], c[1], c[2]).setRotation({ x: c[6], y: c[7], z: c[8], w: c[9] }).setFriction(.8).setCollisionGroups(groups(glass ? WINDOW : STATIC, 0xffff)); this.surface.set(this.world.createCollider(d).handle, c[10]); }
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); this.capsule = this.world.createCollider(RAPIER.ColliderDesc.capsule(this.half, this.radius).setCollisionGroups(groups(PLAYER, STATIC | DOOR | ENEMY | WINDOW)), this.body);
    const w = this.walker = this.world.createCharacterController(.015); w.enableSnapToGround(.35); w.setMaxSlopeClimbAngle(.95); w.setMinSlopeSlideAngle(1.1); w.setApplyImpulsesToDynamicBodies(true); w.setCharacterMass(60);
    this.world.step();
  }
  /** Feet position. */
  place(p: THREE.Vector3) { this.rise = 0; const y = p.y + this.half + this.radius + .02; this.body.setTranslation({ x: p.x, y, z: p.z }, true); this.body.setNextKinematicTranslation({ x: p.x, y, z: p.z }); this.world.propagateModifiedBodyPositionsToColliders(); }
  crouch(on: boolean): boolean { const h = on ? .22 : .55; if (Math.abs(h - this.half) < .01) return on; if (!on) { const t = this.body.translation(), hit = this.cast(new THREE.Vector3(t.x, t.y, t.z), _up, 1.05, STATIC | DOOR); if (hit) return true; } const t = this.body.translation(), dy = h - this.half; this.half = h; this.capsule.setHalfHeight(h); this.body.setTranslation({ x: t.x, y: t.y + dy, z: t.z }, true); return on; }
  /** Moves the capsule and returns whether it stands on something. `out` is what it really travelled. */
  move(d: THREE.Vector3, out: THREE.Vector3): boolean {
    const w = this.walker, t = this.body.translation(), want = Math.hypot(d.x, d.z), mask = groups(PLAYER, STATIC | DOOR | ENEMY | WINDOW); let lift = 0, dy = d.y;
    if (this.rise > 0) { this.rise -= Math.max(want, .004); dy = 0; w.disableSnapToGround(); }
    w.computeColliderMovement(this.capsule, { x: d.x, y: dy, z: d.z }, undefined, mask); let m = w.computedMovement(), grounded = w.computedGrounded() || this.rise > 0;
    if (this.rise > 0 && want < 1e-4) this.rise = 0; if (this.rise <= 0) w.enableSnapToGround(.35);
    if (want > 1e-4 && grounded && m.x * d.x + m.z * d.z < want * want * .55 && (lift = this.stepUp(t, d.x / want, d.z / want)) > 0) { m = { x: d.x, y: lift, z: d.z }; this.rise = .3; grounded = true; }
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }); out.set(m.x, m.y, m.z); return grounded;
  }
  /** Metres still to go before gravity counts again after a step, so the round foot does not slide off its edge. */
  private rise = 0;
  /** Lift, look ahead, land: the height of a step in front of the feet, or 0 when there is a wall. */
  private stepUp(t: { x: number; y: number; z: number }, x: number, z: number): number {
    const MAX = .34, AHEAD = .2, shape = this.capsule.shape, q = { x: 0, y: 0, z: 0, w: 1 }, mask = groups(PLAYER, STATIC | WINDOW), cast = (p: typeof t, v: typeof t, max: number) => this.world.castShape(p, q, v, shape, .005, max, false, undefined, mask, this.capsule)?.time_of_impact ?? max;
    const up = cast({ x: t.x - x * .02, y: t.y, z: t.z - z * .02 }, { x: 0, y: 1, z: 0 }, MAX); if (up < .05) return 0; const high = { x: t.x - x * .02, y: t.y + up - .01, z: t.z - z * .02 }; if (cast(high, { x, y: 0, z }, AHEAD + .02) < AHEAD) return 0;
    const down = cast({ x: t.x + x * AHEAD, y: high.y, z: t.z + z * AHEAD }, { x: 0, y: -1, z: 0 }, up), h = up - .01 - down; return h > .02 ? h + .012 : 0;
  }
  feet(out: THREE.Vector3) { const t = this.body.translation(); return out.set(t.x, t.y - this.half - this.radius - .015, t.z); }
  step(dt: number) { this.acc = Math.min(this.acc + dt, .1); this.world.timestep = Math.min(1 / 30, Math.max(1 / 240, dt)); this.world.step(); }
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, mask = STATIC | DOOR, normal?: THREE.Vector3): { t: number; surface: number; handle: number } | null { const r = this.ray; r.origin = { x: o.x, y: o.y, z: o.z }; r.dir = { x: d.x, y: d.y, z: d.z }; const h = this.world.castRayAndGetNormal(r, max, true, undefined, groups(0xffff, mask)); if (!h) return null; if (normal) normal.set(h.normal.x, h.normal.y, h.normal.z); return { t: h.timeOfImpact, surface: this.surface.get(h.collider.handle) ?? 0, handle: h.collider.handle }; }
  /** Door leaf: a kinematic box that follows its mesh. */
  leaf(w: number, h: number, t: number, surface = 1) { const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()), c = this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, t / 2).setTranslation(w / 2, h / 2, 0).setCollisionGroups(groups(DOOR, 0xffff)), b); this.surface.set(c.handle, surface); return { body: b, collider: c }; }
}
const _up = new THREE.Vector3(0, 1, 0);
