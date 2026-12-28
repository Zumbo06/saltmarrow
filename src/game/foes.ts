// Who else is in the house: brings creatures in out of sight, tells them what can be heard, lets the guns find them, and
// keeps at most five of them awake at once.
import * as THREE from 'three/webgpu';
import { MAX_ACTIVE } from '../data/balance.ts';
import { DOORS, ROOM, SPAWNS, STALL, type RoomId, type Spawn } from '../data/house.ts';
import { doorSound } from '../data/sounds.ts';
import { loadActor, type ActorModel } from '../engine/actor.ts';
import { prop, type Lit } from '../engine/prop.ts';
import type { Physics } from '../engine/physics.ts';
import { Creature } from './creature.ts';
import { Debris } from './debris.ts';
import type { DoorView } from './doors.ts';
import { Footman } from './footman.ts';
import type { Game } from './game.ts';
import { Groom } from './groom.ts';
import type { Struck } from './guns.ts';
import { Hound } from './hound.ts';

/** Kinds of doors with a handle that a hand, a head or a hoof can deal with. */
const OPENABLE = new Set(['panel', 'double', 'barred', 'iron']);
/** The Porter's Lodge, where she saves: its box, its door in the wall to the hall, and the floor just behind that door. */
const LODGE = { box: ROOM.lodge.box, door: DOORS.find((d) => d.id === 'hall_lodge')!, wall: ROOM.hall.box[3] };
const ATTACKS = new Set(['swing', 'grab', 'hold', 'clutch', 'crouch', 'leap', 'rear', 'charge', 'stamp']);
export class Foes {
  g: Game; list: Creature[] = []; debris: Debris; stall: Stall; /** who has hold of Ines */ grip: Creature | null = null; /** off for tests that only walk through the puzzles */ on = true; hole = new THREE.MeshBasicMaterial({ color: 0x090303, side: THREE.DoubleSide });
  private waiting: Spawn[] = []; private models = new Map<string, ActorModel | null>(); private called = new Set<string>(); private age = 0; private depth = new Map<RoomId, number>(); private at: RoomId | null = null;
  constructor(g: Game) {
    this.g = g; this.debris = new Debris(g); this.stall = new Stall(g); g.guns.targets = (from, dir, max) => [...this.list.map((c) => c.target(from, dir, max)), ...this.also.map((f) => f(from, dir, max))].filter((h): h is Struck => !!h).sort((a, b) => a.t - b.t);
    g.onWake = (id) => { if (id === 'boiler_half') { this.called.add('r1'); return; } const c = this.list.find((x) => x.id === id); if (c) { if (!c.dead) c.wake(); } else this.called.add(id); };
    g.onNoise = (at, metres) => this.noise(at, metres); g.onShove = () => { const p = g.player, dir = p.aimDir(new THREE.Vector3()).setY(0).normalize(); for (const c of this.list) { if (c.dead || c !== this.grip && (c.far > 1.5 || (c.at.x - p.feet.x) * dir.x + (c.at.z - p.feet.z) * dir.z < c.far * .4)) continue; c.shoved(dir); } };
    g.onFire = (at) => { for (const c of this.list) if (!c.dead && Math.abs(c.at.y - at.y) < 2) { const d = Math.hypot(c.at.x - at.x, c.at.z - at.z); if (d < .9) c.burning = Math.max(c.burning, 2); else if (d < 4 && c.kind === 'hound') { c.slip.set(c.at.x - at.x, 0, c.at.z - at.z).normalize().multiplyScalar(6); if (!c.act) c.do('yelp'); } } };
  }
  /** More things that can be shot. */ also: ((from: THREE.Vector3, dir: THREE.Vector3, max: number) => Struck | null)[] = [];
  private make(w: Spawn, m: ActorModel) { const c = w.kind === 'footman' ? new Footman(this, w, m) : w.kind === 'hound' ? new Hound(this, w, m) : new Groom(this, w, m); this.list.push(c); return c; }
  /** Asks for a model that will be needed soon. */ call(name: string) { this.fetch(name); return !!this.models.get(name); }
  /** Steps in at once and in full view: the two guests that pull free of the Household. */
  bring(w: Spawn) { const m = this.models.get(this.name(w)); if (!m) return null; const c = this.make(w, m); c.stand(); c.notice(); c.feel('hunting'); return c; }
  private name(s: Spawn) { return s.model ?? s.kind; }
  private fetch(name: string) { if (this.models.has(name)) return; this.models.set(name, null); void loadActor(name, this.g.p.house.shared.reflections).then((m) => this.models.set(name, m)); }
  /** Everybody, now: for the tests, which never wait. */
  async all() { await Promise.all([...new Set(SPAWNS.map((s) => this.name(s)))].map(async (n) => this.models.set(n, await loadActor(n, this.g.p.house.shared.reflections)))); }
  reset() { for (const c of this.list) c.remove(); this.list = []; this.debris.clear(); this.grip = null; this.called.clear(); this.waiting = [...SPAWNS]; this.age = 0; this.at = null; this.stall.set(this.g.state.is('groom_out') ? 1 : 0); }

  // ---- arriving
  private arrive() {
    const g = this.g, s = g.state; if (this.at !== g.room) { this.at = g.room; this.depth = new Map([[g.room, 0]]); const q: RoomId[] = [g.room]; for (const r of q) { const n = this.depth.get(r)! + 1; for (const d of DOORS) if (d.rooms.includes(r)) for (const o of d.rooms) if (!this.depth.has(o)) { this.depth.set(o, n); q.push(o); } } }
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const w = this.waiting[i], lies = s.dead[w.id], called = this.called.has(w.id); if ((this.depth.get(w.room) ?? 9) > 2) continue; const early = w.habit === 'mounted' || w.habit === 'fold'; if (!lies && !called && w.when && !s.is(w.when) && !early) continue; const m = this.models.get(this.name(w)); if (!m) { this.fetch(this.name(w)); continue; }
      if (this.age > 1.5 && !early && this.sees(w)) continue; /* nothing appears in view */ this.waiting.splice(i, 1); const c = this.make(w, m);
      if (lies) { c.at.set(lies[0], lies[1], lies[2]); c.yaw = lies[3]; c.room = g.p.house.roomAt(_a.copy(c.at).setY(c.at.y + .5), w.room); g.actors.enter(c.lit, c.room); c.rest(); continue; }
      if (w.kind === 'groom' && s.is('groom_out') && !called) { c.at.set(STALL.at[0], STALL.at[1], STALL.at[2] + 2.3); c.last.copy(c.at); c.feel('searching'); } if (w.habit !== 'mounted' && w.habit !== 'fold') c.stand(); if (w.id === 'r1' && called) { const door = g.doors.get('cellar_boiler'); if (door.target < .5) { g.doors.set('cellar_boiler', true, c.at); g.onSound('open_iron', door.handle, 1); } c.last.set(-13.4, c.at.y, -8.4); c.feel('suspicious'); c.since = 2; } else if (called) c.wake();
    }
  }
  /** Could Ines see somebody standing there? */
  private sees(w: Spawn) { const g = this.g; if (!g.p.house.rooms.get(w.room)!.visible) return false; _a.set(w.at[0], w.at[1] + 1.2, w.at[2]); const d = _b.copy(_a).sub(g.player.eye), l = d.length(); return l < 30 && !g.p.phys.cast(g.player.eye, d.divideScalar(l), l, 1 | 2); }

  // ---- what they can know
  /** A noise carries this many metres; every shut door on the way swallows almost half of it. */
  noise(at: THREE.Vector3, metres: number) {
    if (metres <= 0) return; const from = this.g.p.house.roomAt(_a.copy(at).setY(at.y + .8), this.g.room), shut = new Map<RoomId, number>(); if (from === 'lodge') return; /* nothing that she does in there is heard */ for (const c of this.list) { if (c.dead) continue; const d = Math.hypot(c.at.x - at.x, (c.at.y - at.y) * 1.6, c.at.z - at.z); if (d > metres) continue; let n = shut.get(c.room); if (n === undefined) { const way = from === c.room ? [] : this.g.doors.route(from, c.room, () => true); n = way ? way.filter((w) => this.g.doors.get(w.id).amount < .3).length + Math.max(0, way.length - 2) * .5 : 9; shut.set(c.room, n); } const reach = metres * .58 ** n; if (d < reach) c.hear(at, 1 - d / reach); }
  }
  /** One of them has seen her: the others in the room look up. */
  alarm(by: Creature) { for (const c of this.list) if (c !== by && !c.dead && c.room === by.room && c.mood !== 'hunting') c.hear(by.last, .5); }
  /** At most two attack at the same time, and only one Hound. */
  may(c: Creature) { if (this.safe) return false; let n = 0; for (const o of this.list) if (o !== c && !o.dead && ATTACKS.has(o.act)) { if (c.kind === 'hound' && o.kind === 'hound') return false; n++; } return n < 2; }
  // ---- the Porter's Lodge: the one room of the house that is hers
  /** Just behind its door: where they believe her to be. */ readonly inside = new THREE.Vector3(LODGE.box[0] + .35, LODGE.box[1], LODGE.door.at[2]);
  /** She is in it. Nothing sees her there, nothing hears her and nothing can hurt her. */
  get safe() { return this.g.room === 'lodge'; }
  /** Nothing gets past its door, not with a leap, a lunge or a push either: whatever stands beyond the wall of the hall is put back in front of it. */
  bar(c: Creature) { const p = c.at, b = LODGE.box, x = LODGE.wall - c.girth; if (p.x <= x || p.x > b[3] || p.z < b[2] - .25 || p.z > b[5] + .25 || Math.abs(p.y - b[1]) > 1.5) return; p.x = x; const z = LODGE.door.at[2]; p.z = Math.max(z - .4, Math.min(z + .4, p.z)); }
  private shutIn = false;
  /** Its door falls shut behind her when something is after her, once each time she comes in. After that it is hers to open. */
  private refuge() {
    if (!this.safe) { this.shutIn = false; return; } const g = this.g, d = LODGE.door, v = g.doors.get(d.id); if (v.target < .5) this.shutIn = true; if (this.shutIn || g.player.feet.x < d.at[0] + .5 || !this.hunted) return; this.shutIn = true;
    if (v.dir < 0) for (const c of this.list) if (!c.dead && Math.abs(c.at.y - d.at[1]) < 1 && Math.hypot(c.at.x - d.at[0], c.at.z - d.at[2]) < 1.5) c.slip.x = Math.min(c.slip.x, -9); // the leaf hangs in the hall, and hits whoever stands there
    g.doors.set(d.id, false); g.onSound(doorSound(d, false), v.handle, 1); if (!g.state.marks.refuge) { g.state.marks.refuge = 1; g.onSay('The door falls shut behind her. Nothing in this house comes into the Lodge.', 5); }
  }
  /** What is between two points that creatures do not pass: shut doors, and the door of the Porter's Lodge even when it is open. */
  shut(a: THREE.Vector3, b: THREE.Vector3): DoorView | null { const v = this.g.doors.between(a, b); if (v) return v; const l = this.g.doors.get('hall_lodge'), d = l.def; return Math.abs(a.y - d.at[1]) < 1 && (a.x - d.at[0]) * (b.x - d.at[0]) <= 0 && Math.abs((a.z + b.z) / 2 - d.at[2]) < d.w ? l : null; }
  /** Can it get this door open? Only while it is after her, and only a door that she could walk through herself. The one of the Lodge never. */
  opens(c: Creature, v: DoorView): boolean { const d = v.def, s = this.g.state; return c.mood === 'hunting' && d.id !== 'hall_lodge' && OPENABLE.has(d.kind) && v.sealed <= 0 && (d.opensFrom ? s.opened.has(d.id) : !d.lock || s.opened.has(d.id) || d.lock.type === 'item' && s.has(d.lock.item)); }
  force(c: Creature, v: DoorView, speed: number) { if (v.target > .5) return; this.g.doors.force(v.def.id, c.at, speed); this.g.onSound(doorSound(v.def, true), v.handle, 1); }
  /** The doorway that a walk of `long` metres leads through. */
  gap(at: THREE.Vector3, dir: THREE.Vector3, long: number): string | null { for (const d of DOORS) { if (d.w > 4 || Math.abs(d.at[1] - at.y) > 1) continue; const ax = d.along === 'x', p = ax ? d.at[2] - at.z : d.at[0] - at.x, v = ax ? dir.z : dir.x, t = p / (v || 1e-6); if (t < -.6 || t > long) continue; const side = ax ? at.x + dir.x * t - d.at[0] : at.z + dir.z * t - d.at[2]; if (Math.abs(side) < d.w / 2 + .35) return d.id; } return null; }
  fell(c: Creature) { if (this.grip === c) this.grip = null; }

  update(dt: number) {
    this.stall.update(dt); this.debris.update(dt); if (!this.on) return; this.age += dt; this.arrive(); this.refuge(); const p = this.g.player; if (p.noise > 0) this.noise(p.feet, p.noise);
    // whoever stands behind a door that opens is pushed out of the way of the leaf
    for (const v of this.g.doors.all.values()) if (v.moving) for (const c of this.list) if (!c.dead && this.g.doors.touches(v, c.at, c.girth, _a)) c.aside(_a, dt);
    const up = this.list.filter((c) => !c.still), near = (c: Creature) => (c.dead ? -99 : 0) + c.at.distanceTo(p.feet) - (c.mood === 'hunting' ? 20 : 0) - (c.act ? 20 : 0) + Math.abs(c.at.y - p.feet.y) * 3; up.sort((a, b) => near(a) - near(b)); let n = 0; for (const c of up) { if (c.dead) { c.update(dt); continue; } if (n >= MAX_ACTIVE) break; if (near(c) > 26 && !this.g.p.house.rooms.get(c.room)!.visible) break; n++; c.update(dt); }
  }
  /** Is anything after her? */
  get hunted() { return this.list.some((c) => !c.dead && c.mood === 'hunting' && c.at.distanceTo(this.g.player.feet) < 16); }
}

/** The iron doors of the stall in the theatre. They only ever open from the inside, once. */
class Stall {
  private leaves: { lit: Lit; col: ReturnType<Physics['leaf']>; side: number }[] = []; private open = 0; private going = false; private shake = 0; private v = 0;
  constructor(g: Game) { for (const side of [-1, 1]) { const o = prop(g.p.house, side < 0 ? 'stall_l' : 'stall_r'); o.position.set(STALL.at[0] + side * STALL.w / 2, STALL.at[1], STALL.at[2]); const col = g.p.phys.leaf(STALL.w / 2, STALL.h, .08, 2); this.leaves.push({ lit: g.actors.add(o, 'theatre', 1.4), col, side }); } this.set(0); }
  bang() { this.shake = .5; } burst() { this.going = true; this.v = 9; }
  set(a: number) { this.open = a; this.going = false; this.shake = this.v = 0; this.put(true); }
  update(dt: number) { if (this.going) { this.open = Math.min(1, this.open + this.v * dt * .35); this.v *= Math.exp(-1.2 * dt); if (this.open >= 1) { this.going = false; } this.put(); } else if (this.shake > 0) { this.shake = Math.max(0, this.shake - dt); this.put(); } }
  private put(now = false) { for (const l of this.leaves) { const o = l.lit.root, a = l.side * (this.open * 1.95 + Math.abs(Math.sin(this.shake * 34)) * this.shake * .05); o.rotation.y = a; const c = l.col.body, q = _q.setFromAxisAngle(_up, a + (l.side > 0 ? Math.PI : 0)), t = { x: o.position.x, y: o.position.y, z: o.position.z }; if (now) { c.setTranslation(t, true); c.setRotation(q, true); } c.setNextKinematicTranslation(t); c.setNextKinematicRotation(q); } }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
