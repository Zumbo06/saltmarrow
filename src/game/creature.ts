// What every creature of the house has in common: a body, senses, a way to walk, wounds and a place to fall.
import * as THREE from 'three/webgpu';
import { AMMO, damage, REGIONS, type Ammo } from '../data/balance.ts';
import type { EnemyKind, RoomId, Spawn } from '../data/house.ts';
import type { ActorModel } from '../engine/actor.ts';
import { Body, type Feet } from '../engine/body.ts';
import { Fade, Spring } from '../engine/motion.ts';
import type { Size } from '../engine/nav.ts';
import { DOOR, STATIC } from '../engine/physics.ts';
import type { Lit } from '../engine/prop.ts';
import type { DoorView } from './doors.ts';
import type { Foes } from './foes.ts';
import type { Sound } from '../data/sounds.ts';
import type { Game } from './game.ts';
import type { Struck } from './guns.ts';
import { carry, hole, splatter, type Wound } from './wounds.ts';

/** GDD: every enemy moves between five states. */
export type Mood = 'habit' | 'suspicious' | 'hunting' | 'searching' | 'returning';
/** What a shot did as a whole: the limb that decides, how many pellets, and whether it was a blast from close by. */
export interface Blow { region: string; bone: string; ammo: Ammo; dir: THREE.Vector3; n: number; blast: boolean }

export const ease = (r: number, dt: number) => 1 - Math.exp(-r * dt), smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Up at `a`, held, and back down at `b`, with ramps of `r` seconds. */
export const pulse = (t: number, a: number, b: number, r: number) => smooth((t - a) / r) * smooth((b - t) / r);
export const UP = new THREE.Vector3(0, 1, 0);
const HOLES = 7;

/** An endless sound, its share of the volume and its speed. */
export type Hum = [name: string, v: number, rate: number];
export abstract class Creature {
  g: Game; foes: Foes; spawn: Spawn; kind: EnemyKind; body: Body; lit: Lit; room: RoomId; at = new THREE.Vector3(); yaw: number; /** how the whole body is tipped over */ lean = new THREE.Quaternion();
  health: number; mood: Mood = 'habit'; /** seconds in this mood */ since = 0; dead = false; /** a body that has come to rest */ still = false; /** what it is doing right now, and for how long */ act = ''; t = 0;
  /** where it believes her to be, and how long ago it noticed */ last = new THREE.Vector3(); fresh = 99; speed = 0; clock = Math.random() * 20; burning = 0; /** thrown or pushed: metres a second that wear off */ slip = new THREE.Vector3(); /** the shut door that keeps it from her */ stuck: DoorView | null = null; /** seconds it has been at that door */ private trying = 0;
  protected size: Size = 'small'; protected radius = .27; protected tall = .6; protected wounds: Wound[] = []; protected way: THREE.Vector3[] | null = null; protected settles = true; private goal = new THREE.Vector3(1e9, 0, 0); private replan = 0; private holes = 0; private solid: ReturnType<Game['p']['phys']['creature']> | null = null;
  // springs that throw head and chest about when something hits them: forward, sideways, and their speeds
  protected chest = [0, 0, 0, 0]; protected neck = [0, 0, 0, 0];
  // weight: how fast it turns (to its left) and how hard it speeds up, and how what hangs loose lags behind that: forward, to its left
  protected turning = 0; protected gain = 0; protected loose = { f: new Spring(9.5, .24), s: new Spring(8.5, .24) }; /** how much the whole body leans into a turn and into its own speed */ protected leans = [.045, .011]; /** off the floor */ protected hop = 0; /** nose down */ protected nose = 0;
  private tilted = new THREE.Object3D(); private upright = 1; private fade: Fade; private shown = ''; private fresh0 = false; private yaw0 = 0; private speed0 = 0; private thudded = false;
  constructor(foes: Foes, spawn: Spawn, model: ActorModel, feet: Feet, health: number, centre = 'pelvis') {
    this.foes = foes; this.g = foes.g; this.spawn = spawn; this.kind = spawn.kind; this.room = spawn.room; this.at.set(...spawn.at); this.yaw = spawn.face; this.health = health; this.body = new Body(model, feet); this.body.centre = centre; this.body.root.name = spawn.id; this.lit = this.g.actors.add(this.body.root, spawn.room, .9); this.fade = new Fade([...this.body.skeleton, this.tilted]); this.yaw0 = this.yaw;
  }
  get id() { return this.spawn.id; }
  get forward() { return _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /** Becomes solid for Ines. Bodies on the floor are not. */
  stand() { this.solid ??= this.g.p.phys.creature(this.radius, this.tall); this.solid.move(this.at, true); }
  remove() { this.solid?.remove(); this.solid = null; this.g.actors.remove(this.lit); }
  say(s: Sound, level = .7) { this.g.onSound(s, this.body.at(this.body.centre, new THREE.Vector3()), level); }
  do(act: string) { this.act = act; this.t = 0; this.fresh0 = true; }
  feel(m: Mood) { if (this.mood === m) return; this.mood = m; this.since = 0; this.way = null; this.replan = 0; this.stuck = null; }
  /** She is there: known exactly, right now. */
  notice(at = this.g.player.feet) { if (this.foes.safe) { /* it knows the door she is behind, and will not wait there for long */ this.last.copy(this.foes.inside); this.fresh = Math.max(3, Math.min(5, this.fresh)); return; } this.last.copy(at); this.fresh = 0; }

  // ---- what the kinds decide for themselves
  abstract think(dt: number): void; abstract pose(dt: number): void; abstract react(b: Blow): void; abstract die(b: Blow | null): void; abstract fall(dt: number): void;
  /** Lies where an earlier session left it. */ abstract rest(): void;
  /** What it sounds like as long as it lives. */ abstract get hum(): Hum[];
  /** A noise reached it; 1 is right beside it, 0 the edge of hearing. */ abstract hear(at: THREE.Vector3, strength: number): void;
  /** Ines pushes it away from her. */ shoved(dir: THREE.Vector3) { this.slip.addScaledVector(dir, 4.5); }
  /** The story calls it. */ wake() { this.notice(); this.feel('hunting'); }
  /** Is the soft spot open? */ get exposed() { return false; }

  update(dt: number) {
    if (this.still) return; this.clock += dt; this.t += dt; this.since += dt; this.fresh += dt; if (this.wounds.length) this.resolve(); if (this.burning > 0) this.burn(dt);
    if (this.dead) this.fall(dt); else this.think(dt); const s = this.slip.length(); if (s > .02) { this.step(this.slip.x * dt, this.slip.z * dt); this.slip.multiplyScalar(Math.exp(-6 * dt)); }
    for (const v of [this.chest, this.neck]) for (const i of [0, 1]) { const w = v === this.neck ? 17 : 13; v[i + 2] += (-w * w * v[i] - .62 * w * v[i + 2]) * dt; v[i] += v[i + 2] * dt; }
    this.body.near(this.at.distanceTo(this.g.p.camera.position) < 5.5); this.carry(dt); this.body.pose.clear(); this.pose(dt);
    const now = this.stance; if (this.fresh0 || now !== this.shown) this.fade.start(this.fades(now, this.shown)); this.shown = now; this.fresh0 = false; this.tilted.quaternion.copy(this.lean); this.tilted.position.set(this.nose, this.hop, 0); this.fade.step(dt); this.settle(); this.solid?.move(this.at, false);
  }
  /** Whatever changes the pose from one moment to the next, by name. */
  protected get stance() { return this.act + (this.dead ? ' dead' : ''); }
  /** How long one movement takes to become another. */
  protected fades(_to: string, _from: string) { return .2; }
  /** Puts the pose into the world. */
  settle() { const q = _q.setFromAxisAngle(UP, this.yaw).premultiply(this.still ? this.lean : this.tilted.quaternion); const u = this.upright; if (u > .01 && !this.still) q.multiply(_q2.setFromEuler(_e.set((this.tilted.position.x + Math.max(-.1, Math.min(.12, this.gain * this.leans[1]))) * u, 0, Math.max(-.2, Math.min(.2, -this.turning * this.speed * this.leans[0])) * u, 'XYZ'))); this.body.place(this.at, q, this.settles); if (this.tilted.position.y > 0 && !this.still) { this.body.root.position.y += this.tilted.position.y; this.body.root.updateMatrixWorld(true); } }
  /** What its own movement does to its weight. */
  private carry(dt: number) {
    if (dt < .002) return; const lim = (v: number, m: number) => Math.max(-m, Math.min(m, v)), k = ease(9, dt); this.turning += (lim(wrap(this.yaw - this.yaw0) / dt, 6) - this.turning) * k; this.gain += (lim((this.speed - this.speed0) / dt, 14) - this.gain) * k; this.yaw0 = this.yaw; this.speed0 = this.speed; if (this.dead) this.upright *= 1 - k;
    const s = this.slip.length() > .3 ? this.local(this.slip) : [0, 0]; this.loose.f.step(dt, lim(-this.gain * .045 - s[1] * .05, .7)); this.loose.s.step(dt, lim(-this.turning * (.05 + this.speed * .05) - s[0] * .05, .7));
  }
  /** Its own strength runs through chest, head and limbs: positive is forward. */
  protected whip(chest: number, head: number, limbs = 0) { this.chest[2] += chest; this.neck[2] += head; this.loose.f.v += limbs; }
  /** A falling body meets the floor once: true at the moment when its middle comes lower than this. */
  protected thud(height: number) { if (this.thudded || this.body.at(this.body.centre, _a).y - this.at.y > height) return false; this.thudded = true; _a.y = this.at.y + .05; this.g.effects.puff('dust', _a, UP, 5, .7, 1.6, this.room); return true; }
  /** Nothing on it swings any more. */
  protected get calm() { return Math.abs(this.chest[2]) + Math.abs(this.chest[3]) + Math.abs(this.neck[2]) + Math.abs(this.neck[3]) < .35; }
  /** Bends that the springs ask for. */
  protected shaken(chest: string, head: string) { this.body.bend(chest, this.chest[0], 0, -this.chest[1]); this.body.bend(head, this.neck[0], 0, -this.neck[1]); }
  /** Throws chest and head in a direction of the world. */
  protected jolt(dir: THREE.Vector3, chest: number, head: number) { const [x, z] = this.local(dir); this.chest[2] += z * chest; this.chest[3] += x * chest; this.neck[2] += z * head; this.neck[3] += x * head; this.loose.f.v -= z * chest * .5; this.loose.s.v -= x * chest * .5; }
  /** A direction of the world as seen by the creature: to its left, forward. */
  protected local(d: THREE.Vector3): [number, number] { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return [d.x * c - d.z * s, d.x * s + d.z * c]; }

  // ---- senses
  /** Metres to Ines along the floor; endless on another floor. */
  get far() { const f = this.g.player.feet; return Math.abs(f.y - this.at.y) > 2 ? 99 : Math.hypot(f.x - this.at.x, f.z - this.at.z); }
  /** The same for everything that it does to her: endless while she is in the Porter's Lodge. */
  get away() { return this.foes.safe ? 99 : this.far; }
  /** How far she is off to the side, in radians. */
  off(p = this.g.player.feet) { return Math.abs(wrap(Math.atan2(p.x - this.at.x, p.z - this.at.z) - this.yaw)); }
  /** Nothing solid between two points. */
  clear(a: THREE.Vector3, b: THREE.Vector3) { const d = _d.copy(b).sub(a), l = d.length(); return l < .05 || !this.g.p.phys.cast(a, d.divideScalar(l), l - .04, STATIC | DOOR); }
  /** Can a line be drawn from its chest to hers? */
  get facing() { return this.clear(_a.copy(this.at).setY(this.at.y + 1.05), _b.copy(this.g.player.eye).setY(this.g.player.eye.y - .15)); }

  // ---- walking
  /** Turns towards a point by at most `rate` radians a second; returns what is left. */
  face(p: THREE.Vector3, rate: number, dt: number) { const a = wrap(Math.atan2(p.x - this.at.x, p.z - this.at.z) - this.yaw), m = rate * dt; this.yaw = wrap(this.yaw + Math.max(-m, Math.min(m, a))); return Math.abs(a); }
  /** Moves across the floor, along walls, past other creatures and never into Ines. */
  step(x: number, z: number) {
    for (const o of this.foes.list) { if (o === this || o.dead || Math.abs(o.at.y - this.at.y) > 1.5) continue; const dx = this.at.x - o.at.x, dz = this.at.z - o.at.z, l = Math.hypot(dx, dz), r = this.radius + o.radius + .08; if (l < r && l > .001) { x += dx / l * (r - l) * .2; z += dz / l * (r - l) * .2; } }
    const f = this.g.player.feet, r = this.radius + .33, dx = this.at.x + x - f.x, dz = this.at.z + z - f.z, l = Math.hypot(dx, dz); if (l < r && Math.abs(f.y - this.at.y) < 1.5 && l > .001 && !this.dead) { const k = (r - l) / l; x += dx * k * .5; z += dz * k * .5; }
    this.g.p.nav.slide(this.at, _t.copy(this.at).add(_d.set(x, 0, z)), this.size, _n); this.at.copy(_n); this.foes.bar(this); const room = this.g.p.house.roomAt(_t.copy(this.at).setY(this.at.y + .9), this.room); if (room !== this.room) { this.room = room; this.g.actors.enter(this.lit, room); }
  }
  /** One step on the way to a point at up to `speed`. Returns the metres left, or -1 when a door or the house is in the way. */
  go(to: THREE.Vector3, speed: number, dt: number, turn = 4): number {
    if ((this.replan -= dt) <= 0 || this.goal.distanceTo(to) > .8) { this.goal.copy(to); this.way = this.g.p.nav.path(this.at, to, this.size); this.replan = rand(.4, .6); } const w = this.way; if (!w?.length) { this.rest0(dt); return -1; }
    const flat = (p: THREE.Vector3) => Math.hypot(p.x - this.at.x, p.z - this.at.z); while (w.length > 1 && flat(w[0]) < .22) w.shift(); const next = w[0], d = flat(next); let left = d; for (let i = 1; i < w.length; i++) left += w[i].distanceTo(w[i - 1]);
    if (d > .02) { const probe = _t.copy(next).sub(this.at).setY(0).multiplyScalar(Math.min(1, (.55 + this.radius) / d)).add(this.at); this.stuck = this.foes.shut(this.at, probe); if (this.stuck) { this.face(next, turn, dt); this.rest0(dt); this.force(this.stuck, dt); return -1; } } else this.stuck = null; this.trying = 0;
    const a = d > .02 ? this.face(next, turn, dt) : 0, want = left < .12 ? 0 : speed * Math.max(0, Math.cos(Math.min(Math.PI / 2, a * 1.15))) * Math.min(1, .35 + left * 1.5); this.speed += (want - this.speed) * ease(7, dt); if (d > .001) { const m = Math.min(d, this.speed * dt) / d; this.step((next.x - this.at.x) * m, (next.z - this.at.z) * m); } return left;
  }
  /** How it deals with a shut door: at which moments it throws itself against it, when it is through, and how fast the leaf swings then. */
  protected get way0(): { hits: number[]; open: number; speed: number } { return { hits: [.35], open: 1.15, speed: 1.15 }; }
  /** Works at the door in its way. */
  private force(v: DoorView, dt: number) {
    if (!this.foes.opens(this, v)) { this.trying = 0; return; } const w = this.way0, was = this.trying; this.trying += dt; for (const [i, t] of w.hits.entries()) if (was < t && this.trying >= t) { this.g.doors.try(v.def.id); this.g.onSound(w.speed > 1.5 ? 'ram' : 'knock', v.handle.clone(), .7 + i * .15); this.chest[2] += w.speed > 1.5 ? 6 : 3; }
    if (this.trying >= w.open) { this.trying = 0; this.foes.force(this, v, w.speed); if (w.speed > 1.5) this.chest[2] += 8; }
  }
  /** How much room it takes at a door. */ get girth() { return this.radius + .05; }
  /** Out of the way of something heavy that moves. */
  aside(dir: THREE.Vector3, dt: number) { this.step(dir.x * 3.4 * dt, dir.z * 3.4 * dt); }
  /** Comes to a halt. */
  protected rest0(dt: number) { this.speed += (0 - this.speed) * ease(9, dt); if (this.speed < .02) this.speed = 0; }
  /** A place on the floor near a point, for looking around. */
  protected about(p: THREE.Vector3, r: number) { const a = Math.random() * 6.283, d = rand(.4, 1) * r; return this.g.p.nav.floor(_t.set(p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d), this.size, .8) ?? null; }

  // ---- being shot
  target(from: THREE.Vector3, dir: THREE.Vector3, max: number): Struck | null {
    if (this.dead) return null; const h = this.body.hit(from, dir, max, this.kind === 'groom' ? 2.1 : 1.6); if (!h) return null;
    return { t: h.t, hit: (ammo, d, at) => { this.wounds.push({ region: h.region, bone: h.bone, ammo, dir: d.clone(), at: at.clone(), far: h.t, harm: damage(this.kind, h.region, ammo, this.exposed) * carry(ammo, h.t) }); } };
  }
  private resolve() {
    const all = this.wounds; this.wounds = []; let sum = 0; const by = new Map<string, Wound[]>(); for (const w of all) { sum += w.harm; const l = by.get(w.region); if (l) l.push(w); else by.set(w.region, [w]); }
    const R = REGIONS[this.kind], main = [...by.values()].sort((a, b) => +!!R[b[0].region].weak - +!!R[a[0].region].weak || b.reduce((s, w) => s + w.harm, 0) - a.reduce((s, w) => s + w.harm, 0))[0], w = main[0], blow: Blow = { region: w.region, bone: w.bone, ammo: w.ammo, dir: w.dir, n: main.length, blast: w.ammo === 'buckshot' && w.far < 3 && all.length >= 4 };
    all.forEach((q, i) => this.splatter(q, i < 5, all.length)); if (w.ammo === 'phosphor') this.burning = AMMO.phosphor.burn!.seconds; if (w.far < 2) this.g.glass.splash('blood', w.ammo === 'lead' || w.ammo === 'steel' ? 2 : 5, .8); this.health -= sum; this.notice(); if (this.health <= 0) this.kill(blow); else this.react(blow);
  }
  kill(b: Blow | null) { if (this.dead) return; this.health = 0; this.dead = true; this.stuck = null; this.solid?.remove(); this.solid = null; this.do('fall'); this.die(b); this.g.state.dead[this.id] = [this.at.x, this.at.y, this.at.z, this.yaw]; this.foes.fell(this); }
  /** The body has come to rest: remembers where. */
  protected finish() { this.still = true; this.g.state.dead[this.id] = [this.at.x, this.at.y, this.at.z, this.yaw]; }
  private burn(dt: number) { const b = AMMO.phosphor.burn!; this.burning -= dt; if (this.dead) return; this.health -= b.perSecond * dt; if (Math.random() < dt * 26) { this.body.at(this.body.centre, _a); _a.x += rand(-.2, .2); _a.y += rand(-.3, .5); _a.z += rand(-.2, .2); this.g.effects.puff('fire', _a, UP, 1, .5, 1.3, this.room); } if (this.health <= 0) this.kill(null); }
  private splatter(w: Wound, loud: boolean, of: number) {
    const r = REGIONS[this.kind][w.region]; splatter(this.g, r, w, w.region === 'head' || w.region === 'man' || w.region === 'horse' || w.region === 'jaws', loud, of, this.room); if (r.brass || r.weak || this.holes >= HOLES) return; this.holes++; hole(this.body, w, this.foes.hole);
  }
  /** Which way can a body of this length fall? The wanted one first; null when there is room nowhere. */
  protected space(dir: THREE.Vector3, long: number): THREE.Vector3 | null { const phys = this.g.p.phys, a = Math.atan2(dir.x, dir.z); for (const k of [0, .7, -.7, 1.4, -1.4, 2.3, -2.3, Math.PI]) { const d = new THREE.Vector3(Math.sin(a + k), 0, Math.cos(a + k)); if (phys.cast(_a.copy(this.at).setY(this.at.y + .55), d, long, STATIC | DOOR) || phys.cast(_a.setY(this.at.y + 1.25), d, long * .85, STATIC | DOOR)) continue; const g = phys.cast(_a.copy(this.at).addScaledVector(d, long * .8).setY(this.at.y + .5), _b.set(0, -1, 0), .75, STATIC); if (g && Math.abs(.5 - g.t) < .16) return d; } return null; }
}
const _f = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _t = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
