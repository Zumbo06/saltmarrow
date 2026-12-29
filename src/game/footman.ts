// Footman: a servant or a dinner guest, dead and still working. Hunts by sight, slow and close, and dies of one shot in the
// governor at the back of the neck.
import * as THREE from 'three/webgpu';
import { ENEMY, NOISE } from '../data/balance.ts';
import type { Spawn } from '../data/house.ts';
import type { ActorModel } from '../engine/actor.ts';
import { curve, type Keys } from '../engine/motion.ts';
import { Creature, ease, pulse, rand, smooth, UP, wrap, type Blow, type Hum } from './creature.ts';
import type { Foes } from './foes.ts';

const E = ENEMY.footman, FEET = { foot_l: .075, foot_r: .075, ball_l: .015, ball_r: .015, calf_l: .06, calf_r: .06, pelvis: .12, spine_03: .13, head: .09, hand_l: .03, hand_r: .03, lowerarm_l: .045, lowerarm_r: .05 };
/** Metres a second at which the walk of each model keeps its feet on the ground. */
/** Lady Ashcombe, Miss Vane and Mrs Pryce wear trains. */
export const LADY = /ashcombe|vane|pryce/;
const GAIT: Record<string, number> = { footman: .85, guest_ashcombe: .508, guest_lisle: .701, guest_merrow: .692, guest_pryce: .337, guest_thole: 1.283, guest_vane: .561 };
/** GDD: every attack can be seen and heard at least one second before it lands. */
const SWING = { warn: 1.05, land: 1.22, end: 2.3, reach: 1.25, from: 1.95 }, GRAB = { warn: 1.1, end: 2.3, reach: .82, from: 2.1, hold: 1.5 }, CRAWL = .6;
const LASTS: Record<string, number> = { stagger: 1.2, double: .8, push: .75, knee: 1.9, down: 3.1, swing: SWING.end, grab: GRAB.end, hold: GRAB.hold, loose: .9, clutch: 1.9 };
/** Two quick steps back to stay on its feet. */
const BACK: Keys = [[0, 0], [.26, .55], [.4, .6], [.66, 1], [1.2, 1]];
/** Which moment of the clip is shown when: the arm goes up fast, hangs there, draws back a little, comes down like a hammer and is carried on by its own weight. */
const BEAT: Keys = [[0, 0], [.5, .4], [.84, .475], [1.04, .43], [1.15, .55], [1.23, .68], [1.4, .8], [1.68, .98], [2.3, 1.4]];

export class Footman extends Creature {
  private gait: number; private pace: number; private step0 = 0; private seen = 0; private look = Math.random() * .1; /** 0..1 how much it walks */ private walk = 0; private legs = { L: 0, R: 0 }; private piston = 3; private hang = 0; private bodyHits = 0; private heads: number[] = []; private wig = true; private crawl = false; private wait = rand(1, 5); private there = false; private spot: THREE.Vector3 | null = null; private rest1 = 0; private hit = false; /** Seconds until it tries again. */ private breath = 0; /** how it goes down */ private how: 'drop' | 'fold' | 'topple' | 'seize' = 'fold'; private tip = 0; private tipping = 0; private axis = new THREE.Vector3(1, 0, 0); private clip = 0; private turned = 0; private knocked = false; /** 0..1: it knows and wants her */ private hot = 0; /** 0..1: its arms are out for her */ private want = 0; /** 0..1: the hands are at their work */ private busy = 0; /** a jerk of the clockwork in its neck */ private tic = 0; private next = rand(1, 4); private jerk = [0, 0, 0, 0]; private struck = 9;
  constructor(foes: Foes, spawn: Spawn, model: ActorModel) { super(foes, spawn, model, FEET, E.health * (spawn.health ?? 1)); this.gait = GAIT[model.name] ?? .85; this.pace = model.name === 'footman' ? E.speed : Math.max(.7, Math.min(1.3, this.gait * 1.6)); this.wig = model.name === 'footman'; }

  // ---- senses: it sees the lamp from twelve metres, and stops being polite when the lamp finds its face
  private sense(dt: number) {
    if ((this.look -= dt) > 0) return; const step = .1 - this.look; this.look = .1; const g = this.g, d = this.away, p = g.player, off = this.off(), eye = this.body.at('head', _a); let k = 0;
    if (d < 14 && this.clear(eye, _b.copy(p.eye).setY(p.eye.y - .1))) {
      const lamp = g.p.lamp, face = g.lampOn && d < E.sight && _c.copy(eye).sub(lamp.position).normalize().dot(_b.copy(lamp.target.position).sub(lamp.position).normalize()) > .93, front = off < 1.35, gas = g.p.house.rooms.get(g.room)!.data.gas > .5;
      if (face && off < 2) k = 3.4; else if (front && g.lampOn && d < E.sight) k = .5 + 1.4 * (1 - d / E.sight); else if (front && gas && d < 7) k = .8 * (p.crouched ? .6 : 1); else if (front && d < 2.6) k = 1.3; else if (d < .8) k = 1.2;
      if (this.mood === 'hunting' && d < E.sight && off < 2) k = Math.max(k, 1);
    }
    this.seen = Math.max(0, Math.min(1.3, this.seen + (k > 0 ? k : -.3) * step)); if (k > 0 && (this.mood === 'hunting' || this.seen > .35)) this.notice(); if (this.seen >= 1 && this.mood !== 'hunting') { this.feel('hunting'); this.say('notice', .9); this.foes.alarm(this); } else if (this.seen > .35 && (this.mood === 'habit' || this.mood === 'returning')) { this.feel('suspicious'); this.say('servo', .5); }
  }
  hear(at: THREE.Vector3, strength: number) { if (this.mood === 'hunting') { if (this.fresh > 1.5) this.last.copy(at); return; } this.last.copy(at); if (this.mood !== 'suspicious') this.say('servo', .5); this.feel('suspicious'); if (strength > .6) this.since = 1; }
  shoved(dir: THREE.Vector3) { this.slip.addScaledVector(dir, 9); this.jolt(dir, 7, 5); if (this.act === 'hold') this.release(); this.do('push'); this.notice(); this.feel('hunting'); this.say('shoved', 1); }

  think(dt: number) {
    this.sense(dt); this.hang = Math.max(0, this.hang - dt); this.breath -= dt; if (this.act) { this.acting(dt); return; } if (this.crawl) return this.creep(dt);
    switch (this.mood) {
      case 'habit': return this.work(dt);
      case 'suspicious': if (this.since < 1.1) { this.rest0(dt); this.face(this.last, 2.2, dt); return; } if (this.go(this.last, this.pace * .8, dt, 2.6) < .7 && this.since > 1.6 || this.since > 14) this.feel('searching'); return;
      case 'hunting': return this.hunt(dt);
      case 'searching': if (this.since > 10) return this.feel('returning'); if ((this.rest1 -= dt) > 0) { this.rest0(dt); this.yaw = wrap(this.yaw + Math.sin(this.since * 1.3) * .7 * dt); return; } this.spot ??= this.about(this.last, 2.4); if (!this.spot || this.go(this.spot, this.pace * .7, dt, 2.4) < .25) { this.spot = null; this.rest1 = rand(1, 2); } return;
      case 'returning': { const home = _h.set(...this.spawn.at); if (this.go(home, this.pace * .7, dt, 2.4) < .2 || this.since > 60) { this.there = false; this.wait = rand(2, 5); this.feel('habit'); } }
    }
  }
  /** Laying tables, trimming lamps that are not lit, dusting shelves. */
  private work(dt: number) {
    const s = this.spawn, to = s.to; if (!to) { this.rest0(dt); if (Math.abs(wrap(s.face - this.yaw)) > .02) this.yaw += wrap(s.face - this.yaw) * ease(2, dt); return; } if (this.wait > 0) { this.rest0(dt); this.wait -= dt; if (!this.there) this.yaw = wrap(this.yaw + wrap(s.face - this.yaw) * ease(2.5, dt)); return; }
    if (this.go(_h.set(...(this.there ? s.at : to)), this.pace * .62, dt, 2.2) < .16) { this.there = !this.there; this.wait = s.habit === 'pace' ? rand(1.2, 2.6) : rand(4, 7); }
  }
  private hunt(dt: number) {
    const p = this.g.player, d = this.away; if (this.fresh > 9) return this.feel('searching'); const left = this.go(this.fresh < 2.5 ? p.feet : this.last, this.pace * (this.legs.L + this.legs.R ? .75 : 1), dt, 3.2);
    if (left < 0 && this.stuck && this.stuck.amount < .5 && !this.foes.opens(this, this.stuck) && (this.rest1 -= dt) < 0) { this.rest1 = rand(1.8, 2.6); this.g.onSound('knock', this.stuck.handle.clone(), .7); this.chest[2] += 3; } if (left >= 0 && left < .5 && this.fresh > 2.5) return this.feel('searching');
    if (d < GRAB.from && this.fresh < .6 && this.off() < .6 && this.hang <= 0 && this.breath <= 0 && !this.g.over && this.facing && this.foes.may(this)) { this.hit = false; if (this.piston > 0 && d < 1.7 && Math.random() < .42 && !this.foes.grip) { this.do('grab'); this.say('piston', .8); } else if (d < SWING.from) { this.do('swing'); this.say('windup', 1); } }
  }
  /** On its belly, for good. */
  private creep(dt: number) { if (this.fresh > 12) return; const d = this.away; this.go(this.fresh < 2.5 ? this.g.player.feet : this.last, CRAWL, dt, 1.6); if (this.speed > .1 && Math.floor(this.clock) !== Math.floor(this.clock - dt)) this.say('crawl', .8); if (d < 1 && this.off() < .8 && this.fresh < 1 && this.foes.may(this)) { this.hit = false; this.do('clutch'); this.say('windup', .7); } }
  private acting(dt: number) {
    const t = this.t, p = this.g.player, d = this.away; this.speed = 0;
    switch (this.act) {
      case 'swing': if (t < SWING.warn) this.face(p.feet, 2, dt); if (t > SWING.warn - .1 && t < SWING.land + .12 && d > .75) { const f = this.forward; this.step(f.x * E.lunge * dt, f.z * E.lunge * dt); } if (t >= SWING.land - .57 && t - dt < SWING.land - .57) this.say('swing', 1); if (t >= SWING.warn && t - dt < SWING.warn) this.whip(-1.6, -2.4); if (t >= SWING.land && t - dt < SWING.land) { this.struck = 0; this.whip(3.4, 6.5, 3); } if (!this.hit && t >= SWING.land) { this.hit = true; if (d < SWING.reach && this.off() < .85 && this.facing) { this.g.hurt(E.swing, this.at); this.say('blow', 1); } } break;
      case 'clutch': if (t < 1) this.face(p.feet, 1.4, dt); if (t >= 1.05 && t - dt < 1.05) this.whip(2, 4); if (!this.hit && t >= 1.05) { this.hit = true; if (d < 1.05 && this.off() < .9) { this.g.hurt(E.swing / 2, this.at); this.say('blow', .7); } } break;
      case 'grab': if (t >= GRAB.warn && t - dt < GRAB.warn) this.whip(3, 3, 2); if (t < GRAB.warn) this.face(p.feet, 2.4, dt); else if (t < GRAB.warn + .45) { const f = this.forward; if (d > .62) this.step(f.x * E.lunge * dt, f.z * E.lunge * dt); if (d < GRAB.reach && this.off() < .7 && this.facing && !this.foes.grip) { this.foes.grip = this; this.do('hold'); this.whip(-3.5, 5); this.g.grabbed(); this.say('grip', 1); } } break;
      case 'hold': p.gripped = .1; this.g.p.witness.shake(.16); this.face(p.feet, 6, dt); if (d > .6) { const f = this.forward; this.step(f.x * dt, f.z * dt); } if (t >= GRAB.hold - .02) { this.g.hurt(E.grab, this.at); p.knock.copy(this.forward).multiplyScalar(5); this.release(); this.do('loose'); this.whip(5, 4, 5); return; } break;
      case 'down': if (t > 1.7 && !this.knocked) { this.knocked = true; this.say('servo', .7); } break;
    }
    if (t >= (LASTS[this.act] ?? 1)) { if (this.act === 'hold') this.release(); this.act = ''; this.lean.identity(); this.wait = 0; this.breath = rand(.8, 1.6); }
  }
  private release() { if (this.foes.grip === this) this.foes.grip = null; this.g.player.gripped = 0; }

  // ---- being shot
  react(b: Blow) {
    this.feel('hunting'); const now = this.clock, arm = b.bone.endsWith('_l'); if (b.blast) { this.cancel(); this.jolt(b.dir, 14, 12); this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(9); this.axis.set(b.dir.z, 0, -b.dir.x).normalize(); this.knocked = false; this.do(this.crawl ? 'push' : 'down'); this.say('knockdown', 1); return; }
    switch (b.region) {
      case 'head': this.jolt(b.dir, 5, 20); if (this.wig) { this.wig = false; const w = this.body.detach('Wig'); if (w) this.foes.debris.drop(w, this.room, _a.copy(b.dir).multiplyScalar(1.6).setY(1.4), 'wig'); this.say('wig_off', .8); } this.heads = this.heads.filter((t) => now - t < 5); if (this.heads.length < 2 && !this.crawl) { this.heads.push(now); this.cancel(); this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(2.2); this.do('stagger'); } break;
      case 'forearm': this.jolt(b.dir, 2.5, 1.5); this.piston -= b.ammo === 'steel' ? 3 : 1; if (this.piston <= 0 && this.piston > -9) { this.piston = -99; this.hang = 1.2; if (this.act === 'grab' || this.act === 'hold') this.cancel(); this.g.effects.puff('steam', this.body.at('lowerarm_r', _a), UP, 8, .6, 1.2, this.room); this.say('piston_break', 1); } break;
      case 'arm': this.jolt(b.dir, 3, 2); if (this.act === 'swing' || this.act === 'clutch') this.cancel(); if (arm) this.hang = 2; break;
      case 'legL': case 'legR': { const k = b.region === 'legL' ? 'L' : 'R'; this.legs[k]++; this.jolt(b.dir, 4, 3); if (this.legs[k] >= 2) { this.cancel(); if (!this.crawl) { this.crawl = true; this.turned = 0; this.say('fall', .8); } } else if (!this.crawl) { this.cancel(); this.do('knee'); this.say('snap', .7); } break; }
      default: this.jolt(b.dir, 4.5, 3); if (++this.bodyHits % 3 === 0 && !this.crawl) { this.cancel(); this.do('double'); this.say('flinch', 1); }
    }
  }
  private cancel() { if (this.act === 'hold') this.release(); this.act = ''; this.lean.identity(); }
  die(b: Blow | null) {
    if (this.foes.grip === this) this.release(); const dir = b ? new THREE.Vector3(b.dir.x, 0, b.dir.z).normalize() : this.forward.clone(); this.tip = 0; this.tipping = 0; this.clip = 0; this.turned = 0; if (this.crawl) { this.how = 'drop'; this.clip = 2.2; return; }
    if (b?.region === 'governor') {
      this.how = 'seize'; for (const n of ['BallL', 'BallR']) { const o = this.body.detach(n); if (o) this.foes.debris.drop(o, this.room, new THREE.Vector3(rand(-1, 1), rand(1.6, 3), rand(-1, 1)).addScaledVector(dir, 2.4), 'ball'); } this.say('whistle', 1); this.g.effects.puff('spark', this.body.at('governor', _a), UP, 8, .9, 1.2, this.room); this.g.noise(this.at.clone(), NOISE.steam); // GDD: a clean kill is the loudest kill
      const way = this.space(this.forward.clone(), 1.75); if (way) this.axis.set(way.z, 0, -way.x); else this.how = 'drop'; return;
    }
    if (b?.region === 'head' && !b.blast) { this.how = 'drop'; this.jolt(b.dir, 3, 16); this.say('dies_quiet', 1); return; } const limb = b && (b.blast || /arm|leg/.test(b.region)), way = limb ? this.space(dir, 1.75) : null; if (way) { this.how = 'topple'; this.say('flinch', 1); this.axis.set(way.z, 0, -way.x); this.tipping = b!.blast ? 2.6 : 1.1; if (b!.blast) this.slip.copy(way).multiplyScalar(6); this.jolt(dir, 6, 5); return; }
    this.how = 'fold'; this.say('dies', 1); this.slip.copy(dir).multiplyScalar(2); this.jolt(dir, 6, 4);
  }
  fall(dt: number) {
    const t = this.t, end = this.body.pose.length('Death'); if (this.how === 'seize') { this.leak(dt, 2.6); for (const s of [.25, .85]) if (t >= s && t - dt < s) { this.say('servo', .8); this.slip.addScaledVector(this.forward, 1.3); this.jolt(this.forward, -3, 6); } if (t < 1.35) return; }
    if (this.how === 'topple' || this.how === 'seize') { if (this.tip < 1.5 || this.tipping < 0) { this.tipping += 8.8 * Math.sin(this.tip + .05) * dt; this.tip = Math.min(1.5, this.tip + this.tipping * dt); } if (this.tip >= 1.5 && this.tipping > 0) { const v = this.tipping; /* it bounces a little, like anything that is stiff */ this.tipping = v > 1.4 ? -v * .17 : 0; if (!this.turned) { this.say('fall', 1); this.turned = t; this.thud(9); this.jolt(_c.set(this.axis.z, 0, -this.axis.x), -5, -9); } } this.lean.setFromAxisAngle(this.axis, this.tip); if (this.tip >= 1.5 && !this.tipping && t > this.turned + (this.how === 'seize' ? 3 : 1)) this.finish(); return; }
    const from = this.how === 'drop' ? .5 : .25, rate = this.how === 'drop' ? 1.75 : 1.1, wait = this.how === 'drop' ? 0 : .35; this.clip = Math.max(this.clip, Math.min(end, from + Math.max(0, t - wait) * rate)); if (this.thud(.42)) { this.whip(-2.2, -7, -5); this.chest[3] += rand(-2, 2); this.neck[3] += rand(-5, 5); } if (this.clip >= end && t > 1.2 && (this.calm || t > 5)) this.finish();
  }
  rest() { this.dead = this.still = true; this.how = 'drop'; this.clip = 9; this.wig = false; this.body.near(false); this.body.pose.clear(); this.pose(0); this.settle(); }
  /** A jet of steam that keeps coming out of the neck. */
  private leak(dt: number, seconds: number) { if (this.t < seconds && Math.random() < dt * 40) this.g.effects.puff('steam', this.body.at('governor', _a), _b.set(rand(-.4, .4), 1, rand(-.4, .4)), 1, .3, 1.1, this.room); }

  /** The valve in its neck: how alert it is can be heard in it. */
  get hum(): Hum[] { return this.mood === 'hunting' ? [['footman/valve_hunt_loop', 1, 1], ['footman/governor_spin_loop', 1.3, 1.25]] : [['footman/valve_hiss_loop', 1, 1 + .5 * Math.min(1, this.seen)], ['footman/governor_spin_loop', 1, 1]]; }
  // ---- how it moves
  protected override get stance() { return super.stance + (this.crawl ? ' crawl' : ''); }
  protected override fades(to: string, from: string) { return /^(fall|stagger|double|push|knee|down)/.test(to) ? .18 : to.startsWith('hold') ? .12 : from.startsWith('hold') ? .16 : to.includes('crawl') ? .3 : .24; }
  /** Small things that never stop: the clockwork in its neck jerks, and it leans towards what it wants. */
  private live(dt: number) {
    const hot = this.mood === 'hunting', near = hot && !this.act && this.fresh < 1.5 && this.away < 3.6, idle = this.mood === 'habit' && this.wait > 0 && this.walk < .3; this.struck += dt; this.hot += ((hot ? 1 : 0) - this.hot) * ease(4, dt); this.want += ((near ? 1 : 0) - this.want) * ease(near ? 3 : 7, dt); this.busy += ((idle ? 1 : 0) - this.busy) * ease(2.6, dt);
    if ((this.next -= dt) < 0) { this.next = hot ? rand(.5, 1.7) : rand(1.6, 5); this.tic = rand(.12, .4); this.jerk[0] = rand(-.16, .1); this.jerk[1] = rand(-.2, .2); } this.tic -= dt; for (const i of [0, 1]) this.jerk[i + 2] += ((this.tic > 0 ? this.jerk[i] : 0) - this.jerk[i + 2]) * ease(this.tic > 0 ? 48 : 11, dt);
  }
  /** Arms and head hang on it: they come after everything the body does. */
  private dangle(k: number) { const B = this.body, f = this.loose.f.x * k, s = this.loose.s.x * k; for (const e of ['_l', '_r']) { B.bend('upperarm' + e, -f, 0, s); B.bend('lowerarm' + e, -Math.abs(f) * .55, 0, 0); } B.bend('neck_01', f * .3, 0, -s * .3); }
  pose(dt: number) {
    if (!this.dead) this.live(dt);
    const q = this.body.pose, B = this.body, T = this.clock, t = this.t, a = this.act; if (this.dead && this.how !== 'topple' && this.how !== 'seize') { q.at('Idle', 0); q.mix('Death', this.clip, smooth(this.clip / .4)); if (this.crawl) this.prone(0); this.dangle(.8); this.shaken('spine_02', 'head'); return; }
    if (this.crawl) { this.turned = Math.min(1, this.turned + dt * 1.9); q.at('Idle', 0); q.mix('Death', .5 + 1.7 * this.turned, 1); this.prone(this.turned); this.shaken('spine_02', 'head'); return; }
    this.walk += ((this.speed > .08 ? Math.min(1, this.speed / (this.gait * .7)) : 0) - this.walk) * ease(7, dt); this.step0 += this.speed / this.gait * dt; const L = q.length('Walk'), was = Math.floor((this.step0 - this.speed / this.gait * dt) / L * 2); q.at('Idle', T % q.length('Idle')); if (this.walk > .01) q.mix('Walk', this.step0 % L, this.walk); if (this.walk > .4 && Math.floor(this.step0 / L * 2) !== was) this.g.onSound(this.legs.L + this.legs.R ? 'drag_step' : LADY.test(this.spawn.id) ? 'gown_step' : 'servo_step', this.at.clone(), 1);
    if (this.dead) { // limbs go slack, or stay just as they were
      if (this.how === 'topple') { const k = smooth(this.tip); B.bend('thigh_l', -.7 * k, 0, 0); B.bend('calf_l', 1.3 * k, 0, 0); B.bend('calf_r', .5 * k, 0, 0); B.bend('upperarm_l', 0, 0, .5 * k); B.bend('upperarm_r', 0, 0, -.6 * k); B.bend('spine_01', .3 * k, 0, 0); B.bend('head', 0, .4 * k, .3 * k); } else { const j = (t > .25 ? 1 : 0) + (t > .85 ? 1 : 0); q.mix('Walk', L * (j === 1 ? .22 : j === 2 ? .7 : 0), j ? .85 : 0); B.bend('head', .35, .2, 0); B.bend('upperarm_l', -.5, 0, .2); }
      this.dangle(.6); this.shaken('spine_02', 'head'); return;
    }
    // the shoulders turn against the hips, and the weight goes from one foot to the other
    if (this.walk > .01) { const s = Math.sin(this.step0 / L * 6.283) * this.walk, two = Math.cos(this.step0 / L * 12.566) * this.walk; B.bend('spine_01', .02 * two, .045 * s, .03 * s); B.bend('spine_03', 0, .06 * s, -.035 * s); B.bend('head', -.025 * two, -.08 * s, .012 * s); }
    // its head follows what it has noticed
    if (this.mood !== 'habit' || this.seen > .1) { const y = Math.max(-1, Math.min(1, wrap(Math.atan2(this.last.x - this.at.x, this.last.z - this.at.z) - this.yaw))) * (this.fresh < 3 ? .7 : .2); this.turned += (y - this.turned) * ease(5, dt); } else this.turned += (0 - this.turned) * ease(2, dt); B.bend('neck_01', 0, this.turned * .4, 0); B.bend('head', -.12 * this.hot + this.jerk[2], this.turned * .6 + this.jerk[3], this.jerk[3] * .4);
    if (this.busy > .01) this.gesture(T, this.busy); if (this.hot > .01) { const h = this.hot; B.bend('spine_01', .12 * h, 0, 0); B.bend('head', Math.sin(T * 23) * .012 * h, 0, Math.sin(T * 31) * .015 * h); }
    // so close to her the hands go out by themselves, never quite together
    if (this.want > .01) { const w = this.want, a1 = Math.sin(T * 1.9) * .1, a2 = Math.sin(T * 2.6 + 1) * .1; if (this.piston > 0) { B.bend('upperarm_r', (-.62 + a1) * w, 0, .06 * w); B.bend('lowerarm_r', (-.35 - a2) * w, 0, 0); } if (this.hang <= 0) B.bend('upperarm_l', (-.4 + a2) * w, 0, -.05 * w); B.bend('spine_02', .07 * w, 0, 0); }
    if (a === 'swing') { // up on its toes, down with everything it weighs
      const up = smooth(t / .6) * (1 - smooth((t - SWING.warn) / .16)), s = this.struck, low = s < 1.1 ? smooth(s / .07) * (1 - smooth((s - .22) / .6)) : 0; q.mix('Attack', curve(BEAT, t, _k)[0], pulse(t, 0, SWING.end, .24)); this.stoop(.34 * low); B.bend('spine_01', -.1 * up + .16 * low, -.1 * up, 0); B.bend('spine_03', Math.sin(t * 58) * .007 * up, -.12 * up + .12 * low, 0); B.bend('upperarm_l', .3 * up - .25 * low, 0, .22 * up); B.bend('head', .1 * up, .12 * up, 0);
    }
    else if (a === 'grab' || a === 'hold' || a === 'loose') { const k = a === 'grab' ? smooth(t / GRAB.warn) * smooth((GRAB.end - t) / .5) : a === 'hold' ? 1 : smooth(1 - t / .7), out = a === 'hold' ? 1.35 : 1.15 + smooth((t - GRAB.warn) / .3) * .3, shut = a === 'hold' ? .5 : .1; for (const s of [1, -1]) { const e = s > 0 ? '_l' : '_r'; B.bend('upperarm' + e, -out * k, 0, 0); B.bend('upperarm' + e, 0, s * (.12 - shut) * k, 0); B.bend('lowerarm' + e, .3 * k, 0, 0); } const back = a === 'grab' ? pulse(t, .1, GRAB.warn + .02, .4) : 0, tug = a === 'hold' ? Math.sin(t * 15) * (.5 + .5 * smooth(t / 1.2)) : 0; this.stoop(.26 * back); B.bend('spine_01', -.14 * back + .05 * tug, .05 * Math.sin(t * 7.3) * Math.abs(tug), 0); B.bend('spine_02', (.16 + shut * .3) * k, .09 * tug, 0); B.bend('upperarm_l', .22 * back + Math.sin(t * 9) * .03 * k, 0, 0); B.bend('upperarm_r', .1 * back - Math.sin(t * 8 + 1) * .03 * k, 0, 0); B.bend('head', .1 * k + (a === 'hold' ? Math.sin(T * 19) * .05 : 0), -.12 * tug, .07 * tug); }
    else if (a === 'stagger') { const k = pulse(t, 0, 1.2, .16); B.bend('spine_01', -.22 * k, 0, .1 * k); B.bend('neck_01', -.3 * k, .3 * Math.sin(t * 7) * k, 0); B.bend('upperarm_l', -.4 * k, 0, .5 * k); B.bend('upperarm_r', -.2 * k, 0, -.5 * k); q.mix('Walk', L * (1 - curve(BACK, t, _k)[0] * .46), .65 * k); this.stoop(.16 * pulse(t, .1, .6, .14)); }
    else if (a === 'double') { const k = pulse(t, 0, .8, .15); this.stoop(.5 * k); B.bend('spine_01', .5 * k, 0, 0); B.bend('spine_03', .4 * k, 0, 0); B.bend('upperarm_l', -.3 * k, -.4 * k, 0); B.bend('upperarm_r', -.3 * k, .4 * k, 0); }
    else if (a === 'push') { const k = pulse(t, 0, .75, .12); B.bend('spine_01', -.35 * k, 0, 0); B.bend('head', .3 * k, 0, 0); for (const s of [1, -1]) B.bend(s > 0 ? 'upperarm_l' : 'upperarm_r', -.7 * k, 0, s * .4 * k); }
    else if (a === 'knee') { const k = pulse(t, 0, 1.9, .28), L1 = this.legs.L > this.legs.R || this.legs.L === this.legs.R; this.kneel(k, L1 ? '_l' : '_r', L1 ? '_r' : '_l'); B.bend('spine_01', .3 * k, 0, 0); }
    else if (a === 'down') { const down = smooth(t / .38), up = smooth((t - 1.75) / 1.2), k = down * (1 - up); this.lean.setFromAxisAngle(this.axis, 1.5 * down * (1 - smooth((t - 1.75) / .9))); const kn = pulse(t, 1.9, 3.1, .5); this.kneel(Math.max(kn, k * .35), '_l', '_r'); B.bend('spine_01', .35 * kn + .1 * k, 0, 0); for (const s of [1, -1]) B.bend(s > 0 ? 'upperarm_l' : 'upperarm_r', -.5 * k, 0, s * .8 * k); }
    if (this.hang > 0) { const k = Math.min(1, this.hang * 3); B.bend('upperarm_l', .25 * k, 0, 0); B.bend('lowerarm_l', .9 * k, 0, 0); } if (this.piston < 0) { B.bend('upperarm_r', .2, 0, 0); B.bend('lowerarm_r', .8, 0, 0); } this.dangle(1); this.shaken('spine_02', 'head');
  }
  private stoop(k: number) { for (const e of ['_l', '_r']) { this.body.bend('thigh' + e, -k, 0, 0); this.body.bend('calf' + e, 1.7 * k, 0, 0); this.body.bend('foot' + e, -.7 * k, 0, 0); } }
  private kneel(k: number, down: string, fore: string) { const B = this.body; B.bend('thigh' + down, .12 * k, 0, 0); B.bend('calf' + down, 1.55 * k, 0, 0); B.bend('foot' + down, .5 * k, 0, 0); B.bend('thigh' + fore, -1.35 * k, 0, 0); B.bend('calf' + fore, 1.45 * k, 0, 0); }
  /** Dragging itself along with one arm after the other. */
  private prone(k: number) { const B = this.body, s = this.speed > .05 || this.act === 'clutch' ? 1 : .15, p = this.clock * 3.2, on = this.act === 'clutch' ? pulse(this.t, 0, 1.9, .3) : 0; for (const m of [1, -1]) { const c = Math.sin(p + (m > 0 ? 0 : Math.PI)) * s; B.bend(m > 0 ? 'upperarm_l' : 'upperarm_r', 0, m * (.35 - c * .5) * k, 0); if (m < 0 && on) B.bend('upperarm_r', -.5 * on, .3 * on, 0); } B.bend('spine_01', 0, Math.sin(p) * .12 * s * k, 0); if (!this.dead) { B.bend('neck_01', -.45 * k, 0, 0); B.bend('head', -.35 * k, 0, 0); } }
  /** What the hands do at the end of the way: the work of a servant, without anything to work on. */
  private gesture(T: number, k: number) { const B = this.body, h = this.spawn.habit; if (h === 'lamp') { const f = Math.sin(T * 5) * .06; B.bend('upperarm_r', -1.5 * k, 0, -.12 * k); B.bend('lowerarm_r', -.35 * k + f, 0, 0); B.bend('head', -.35 * k, 0, 0); } else if (h === 'dust') { B.bend('upperarm_r', -.55 * k, Math.sin(T * 2.2) * .45 * k, 0); B.bend('spine_02', .1 * k, Math.sin(T * 2.2) * .12 * k, 0); } else if (h === 'tray') { B.bend('spine_01', .28 * k * (.6 + .4 * Math.sin(T * 1.1)), 0, 0); B.bend('head', .15 * k, 0, 0); } }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _k: number[] = [];
