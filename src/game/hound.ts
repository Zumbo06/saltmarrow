// Hound: blind. It hears steps, shots and clicks, circles outside the lamp beam and comes from the side. Whoever stands
// still or walks crouched is not there for it, unless it runs into her.
import * as THREE from 'three/webgpu';
import { ENEMY } from '../data/balance.ts';
import type { Spawn } from '../data/house.ts';
import type { ActorModel } from '../engine/actor.ts';
import { curve, type Keys } from '../engine/motion.ts';
import { Creature, ease, pulse, rand, smooth, UP, wrap, type Blow, type Hum } from './creature.ts';
import type { Foes } from './foes.ts';

const E = ENEMY.hound, FEET = { hindpaw_l: .03, hindpaw_r: .03, forepaw_l: .03, forepaw_r: .03, forearm_l: .06, forearm_r: .06, shin_l: .06, shin_r: .06, pelvis: .16, spine_02: .24, head: .09, jaw_l: .08, jaw_r: .08 };
const WALK = .8, RUN = 3.1, LIE = 1.47, WARN = 1.05, LEAP = .42, RAISED = .57;
const LASTS: Record<string, number> = { rise: 1.3, crouch: WARN, leap: LEAP, land: .55, deaf: 2, yelp: 3, skid: 1, trip: 1.5, down: 2.2, off: 1.15 };
/** Down fast, weight to and fro, a last pull backwards, and off. */
const COIL: Keys = [[0, 0], [.34, .25], [.78, .33], [.95, .27], [WARN, .34]];

export class Hound extends Creature {
  private phase = 0; private run = 0; private walk = 0; private lie = 1; private limp = false; private drag = false; private bitten = false; private spot: THREE.Vector3 | null = null; private wait = rand(1.5, 3); private pause = 0; private side = Math.random() < .5 ? 1 : -1; private dash = new THREE.Vector3(); private from = new THREE.Vector3(); private roll = 0; private snap0 = 0; private mounted: boolean; private cold = false; private bits = 0; private deaf = 0; /** 0..1: how far the jaws are open */ private jaws = 0; /** nose to the ground, looking for her */ private nosing = 0; private bend = 0; private flag = 0; private gaze = 0;
  constructor(foes: Foes, spawn: Spawn, model: ActorModel) { super(foes, spawn, model, FEET, E.health); this.radius = .3; this.tall = .12; this.mounted = spawn.habit === 'mounted'; this.settles = !this.mounted; this.lie = this.mounted ? 0 : 1; }
  private get gone() { return this.drag ? 1.1 : this.limp ? E.limp : E.speed; }

  // ---- senses
  hear(at: THREE.Vector3, strength: number) {
    if (this.mounted || this.deaf > 0) return; const asleep = this.mood === 'habit' && this.lie > .5; if (asleep && strength < .12) return; this.last.copy(at); this.fresh = 0; if (asleep || this.mood === 'habit') { this.do('rise'); this.say('growl', .6); this.feel(strength > .45 ? 'hunting' : 'suspicious'); return; }
    if (this.mood !== 'hunting') { this.feel('hunting'); this.say('bark', 1); this.wait = rand(.7, 1.6); }
  }
  shoved(dir: THREE.Vector3) { if (this.mounted) return; this.slip.addScaledVector(dir, 6); this.jolt(dir, 6, 6); if (this.act === 'crouch') this.act = ''; this.notice(); this.feel('hunting'); }
  /** The gardener's pipes have gone cold under it, or the grip has failed. */
  wake() { if (this.mounted) { if (this.act !== 'off') { this.do('off'); this.say('growl', 1); this.g.onSound('bracket', this.at.clone(), 1); } return; } if (this.mood !== 'habit') return; this.cold = true; this.last.copy(this.at); this.do('rise'); this.say('growl', .7); this.feel('searching'); }

  protected override get way0() { return { hits: [.3, .95, 1.55], open: 1.6, speed: 2.4 }; }
  think(dt: number) {
    this.deaf = Math.max(0, this.deaf - dt); this.teeth(dt); if (this.act) return this.acting(dt); if (this.away < .72 && this.mood !== 'habit' && this.deaf <= 0) this.notice(); // close enough to feel her breath
    switch (this.mood) {
      case 'habit': this.rest0(dt); if (this.mounted) return; this.lie = Math.min(1, this.lie + dt * .7); return;
      case 'suspicious': this.lie = Math.max(0, this.lie - dt); if (this.since < 1.6) { this.rest0(dt); this.face(this.last, 2, dt); return; } if (Math.abs(this.go(this.last, 1.1, dt, 3)) < .9) this.feel('searching'); return;
      case 'hunting': return this.hunt(dt);
      case 'searching': if (this.since > 15 && !this.cold) return this.feel('returning'); this.roam(dt, this.cold && this.since > 15 ? 5 : 3, 1.15); return;
      case 'returning': if (Math.abs(this.go(_h.set(...this.spawn.at), 1.2, dt, 3)) < .3 || this.since > 60) { this.feel('habit'); } return;
    }
  }
  /** Nose to the ground, round about the last sound. */
  private roam(dt: number, r: number, speed: number) { if ((this.pause -= dt) > 0) { this.rest0(dt); this.yaw = wrap(this.yaw + Math.sin(this.clock * 1.7) * .9 * dt); return; } this.spot ??= this.about(this.cold && this.since > 15 ? _h.set(...this.spawn.at) : this.last, r); if (!this.spot || Math.abs(this.go(this.spot, speed, dt, 3)) < .3) { this.spot = null; this.pause = rand(.4, 1.8); if (Math.random() < .5) this.say('sniff', .5); } }
  private hunt(dt: number) {
    if (this.fresh > 6.5) return this.feel('searching'); const d = this.at.distanceTo(this.last); this.wait -= dt; if (this.fresh > 1.8) return this.roam(dt, 2.2, Math.min(2, this.gone)); // she has gone quiet: it knows roughly, no more
    if (this.wait <= 0 && this.fresh < 1.3 && d < (this.drag ? 1.5 : 4.6) && d > .2 && this.foes.may(this) && (this.drag || !this.beamed || d < 1.6) && this.open(this.at)) { this.do('crouch'); this.say('teeth', 1); return; }
    if (this.drag) { this.go(this.last, this.gone, dt, 2.5); return; } if (!this.spot || this.at.distanceTo(this.spot) < .5 || this.pause < -1.6) { this.spot = this.flank(); this.pause = 0; } this.pause -= dt; this.go(this.spot ?? this.last, d > 6 ? this.gone : Math.min(this.gone, 3.4), dt, 6);
  }
  /** Does her lamp point at it? It does not know why, but it stays out of the warmth. */
  private get beamed() { const l = this.g.p.lamp; return this.g.lampOn && _a.copy(this.at).setY(this.at.y + .6).sub(l.position).normalize().dot(_b.copy(l.target.position).sub(l.position).normalize()) > .86; }
  /** Can it leap at her from here? */
  private open(p: THREE.Vector3) { return this.clear(_c.copy(p).setY(p.y + .6), _b.copy(this.last).setY(this.last.y + .6)); }
  /** A place beside her or behind her, three to four metres off, that it can reach. */
  private flank(): THREE.Vector3 | null { const p = this.g.player, base = Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)); if (Math.random() < .25) this.side = -this.side; let best: THREE.Vector3 | null = null, score = 1e9; for (const a of [1.2, 1.6, 2, 2.5]) for (const s of [this.side, -this.side]) for (const r of [3.6, 2.7]) { const w = base + a * s, f = this.g.p.nav.floor(_a.set(this.last.x + Math.sin(w) * r, this.last.y, this.last.z + Math.cos(w) * r), 'small', .5); if (!f || Math.abs(f.y - this.last.y) > .6) continue; const c = f.distanceTo(this.at) + (s === this.side ? 0 : 2) + (r < 3 ? 1 : 0) + (this.open(f) ? 0 : 6); if (c < score && c > .8) { score = c; best = f.clone(); } } return best; }
  private teeth(dt: number) { const every = this.mood === 'hunting' ? .42 : this.mood === 'habit' ? 1e9 : 1.3; if ((this.snap0 += dt) > every * (this.fresh > 1.8 ? 1.8 : 1)) { this.snap0 = rand(-.12, .1); this.neck[2] += 1.2; this.say('teeth_click', this.mood === 'hunting' ? .6 : .35); } }
  private acting(dt: number) {
    const t = this.t, p = this.g.player; if (this.act !== 'yelp') this.speed = 0;
    switch (this.act) {
      case 'rise': this.lie = 1 - smooth((t - .3) / .9); break;
      case 'off': if (t < .55) break; if (t - dt < .55) { this.mounted = false; this.settles = true; this.lie = 0; this.from.copy(this.at); this.dash.copy(this.g.p.nav.floor(_a.copy(this.at).addScaledVector(this.forward, 1.3), 'small', 2) ?? this.at); this.say('rod', 1); } { const k = Math.min(1, (t - .55) / .5); this.at.lerpVectors(this.from, this.dash, k); this.at.y = this.from.y + (this.dash.y - this.from.y) * k * k + Math.sin(k * Math.PI) * .3; this.stand(); } break;
      case 'crouch': if (t < WARN - .2) this.face(this.last, 5, dt); if (t >= WARN - .42 && t - dt < WARN - .42) this.say('leap', 1); break;
      case 'leap': { const l = this.dash.length(), m = Math.min(dt * l / LEAP, l); this.step(this.dash.x / l * m, this.dash.z / l * m); if (!this.bitten && this.away < .95 && this.off() < 1.3) { this.bitten = true; this.neck[2] += 9; this.neck[3] += rand(-7, 7); this.g.hurt(E.bite, this.at); this.say('bite', 1); } break; }
      case 'yelp': if (!this.spot || this.at.distanceTo(this.spot) < .4) this.spot = this.about(_h.copy(this.at).multiplyScalar(2).sub(p.feet).setY(this.at.y), 2.5) ?? this.flank(); this.go(this.spot ?? this.last, Math.min(this.gone, 3.6), dt, 7); break;
    }
    if (t < (LASTS[this.act] ?? 1)) return; const was = this.act; this.act = ''; this.lean.identity(); this.roll = 0;
    if (was === 'crouch') { this.bitten = false; this.dash.copy(this.last).sub(this.at).setY(0); const l = Math.min(this.drag ? 1 : 4.6, this.dash.length() + .5); this.dash.normalize().multiplyScalar(Math.max(.6, l)); this.do('leap'); } else if (was === 'leap') { this.do('land'); this.whip(4.5, 9, 3); } else if (was === 'land') { this.wait = rand(1.3, 2.8); this.spot = null; this.side = -this.side; } else if (was === 'off') { this.notice(); this.feel('hunting'); this.wait = 1; } else if (was === 'yelp' || was === 'deaf') this.spot = null;
  }

  // ---- being shot
  react(b: Blow) {
    if (this.mounted) { this.wake(); return; } this.lie = 0; this.feel('hunting'); if (b.ammo === 'phosphor') { this.jolt(b.dir, 6, 8); this.do('yelp'); this.say('yelp', 1); return; } if (b.blast) { this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(9); this.jolt(b.dir, 10, 12); this.do('down'); this.say('yelp', 1); return; }
    switch (b.region) {
      case 'plate': this.jolt(b.dir, 2, 14); this.deaf = 2; this.fresh = 99; this.last.copy(this.at); this.do('deaf'); this.feel('searching'); this.say('plate', 1); break;
      case 'jaws': this.jolt(b.dir, 4, 16); this.spot = null; this.do('yelp'); this.say('yelp', 1); break;
      case 'lung': this.jolt(b.dir, 8, 4); this.limp = true; this.say('bellows_torn', 1); this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(3); this.do('skid'); break;
      case 'foreleg': this.slip.copy(this.forward).multiplyScalar(this.speed > 2 ? 9 : 3); this.jolt(b.dir, 3, 3); this.do('trip'); this.say('skid', 1); break;
      case 'hind': this.jolt(b.dir, 5, 3); if (!this.drag) { this.drag = true; this.do('trip'); } this.say('yelp', .7); break;
      default: this.jolt(b.dir, 8, 6); this.bits++; this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(4); this.roll = this.local(b.dir)[0] > 0 ? 1 : -1; this.do('skid'); this.say('yelp', .7); this.say('skid', .8);
    }
  }
  die(b: Blow | null) { this.settles = true; if (this.mounted) { this.mounted = false; this.at.copy(this.g.p.nav.floor(_a.copy(this.at).addScaledVector(this.forward, 1), 'small', 2) ?? this.at); } this.lie = 0; if (b) { this.jolt(b.dir, 9, 10); this.slip.copy(b.dir).setY(0).normalize().multiplyScalar(b.blast ? 8 : 3 + this.speed * .8); this.roll = this.local(b.dir)[0] > 0 ? 1 : -1; } else this.roll = 1; this.say('hound_dies', 1); }
  fall(_dt: number) { if (this.thud(.3)) { this.whip(-3, -8, -4); this.neck[3] += this.roll * 5; } if (this.t > 1.9 && (this.calm || this.t > 3.5)) this.finish(); }
  rest() { this.dead = this.still = true; this.mounted = false; this.settles = true; this.roll = 1; this.t = 9; this.body.near(false); this.body.pose.clear(); this.pose(0); this.settle(); }

  /** Asleep, awake, or with a torn lung: its breath says which. */
  get hum(): Hum[] { return [this.lie > .5 && this.mood === 'habit' ? ['hound/sleep_loop', 1.5, 1] : this.limp ? ['hound/lung_wheeze_loop', 1, 1] : ['hound/bellows_breath_loop', this.mounted ? .6 : 1, this.mood === 'hunting' ? 1.2 : 1]]; }
  // ---- how it moves
  protected override fades(to: string, from: string) { return to === 'leap' ? .12 : to === 'land' ? .12 : /^(yelp|skid|trip|down|deaf)/.test(to) ? .17 : from === 'land' ? .16 : .22; }
  /** Fore and hind legs give way by this much. */
  private squat(fore: number, hind: number) { const B = this.body; for (const e of ['_l', '_r']) { if (fore > .001) { B.bend('upperarm' + e, -.7 * fore, 0, 0); B.bend('forearm' + e, 1.35 * fore, 0, 0); B.bend('forepaw' + e, -.65 * fore, 0, 0); } if (hind > .001) { B.bend('thigh' + e, -.7 * hind, 0, 0); B.bend('shin' + e, 1.3 * hind, 0, 0); B.bend('hock' + e, -.95 * hind, 0, 0); } } }
  /** The long body bows into its turns, nose first, and the tail comes last; the jaws are never quite still. */
  private live(dt: number) {
    const B = this.body, T = this.clock, s = this.loose.s.x, f = this.loose.f.x, a = this.act, open = a === 'leap' ? 1 : a === 'crouch' ? .3 + .1 * Math.sin(T * 9) : a === 'yelp' ? .5 + .4 * Math.sin(T * 13) : 0, every = this.mood === 'hunting' ? .42 : 1.3;
    this.bend += (Math.max(-3, Math.min(3, this.turning)) - this.bend) * ease(10, dt); const y = this.bend * .085; B.bend('spine_01', 0, y * .5, 0); B.bend('spine_02', 0, y, 0); B.bend('neck', -f * .25, y * 1.3, 0); B.bend('head', 0, y * .8, y * .5);
    const wag = this.walk * (1 - this.run), up = this.flag += (this.run * .35 + (a === 'crouch' ? .25 : 0) - (a === 'yelp' || this.limp ? .5 : 0) - this.flag) * ease(7, dt), stiff = a === 'crouch' ? 1 : 0, j = Math.max(open, this.mood === 'habit' || a ? 0 : smooth((this.snap0 - every * .55) / (every * .3)) * .55); this.jaws += (j - this.jaws) * ease(j < this.jaws ? 60 : 20, dt);
    for (let i = 1; i <= 3; i++) B.bend('tail_0' + i, up * (i === 1 ? 1 : .3) + f * .3, -s * .5 + Math.sin(T * 3.1 - i * .9) * (.05 + .11 * wag) * (1 - stiff) + Math.sin(T * 15 - i * .9) * .05 * stiff, 0); if (this.jaws > .01) { B.bend('jaw_l', 0, -.3 * this.jaws, 0); B.bend('jaw_r', 0, .3 * this.jaws, 0); }
  }
  pose(dt: number) {
    const q = this.body.pose, B = this.body, T = this.clock, t = this.t, a = this.act; this.hop = this.nose = 0; if (this.mounted) { q.at('Attack', RAISED - .02); const k = a === 'off' ? Math.sin(t * 70) * .05 * t : 0; B.bend('spine_01', 0, k, k); B.bend('head', -.1 + k * 2, .2, 0); return; }
    this.phase += this.speed * dt; const fast = this.speed > 2.1; this.run += ((fast ? 1 : 0) - this.run) * ease(8, dt); this.walk += ((this.speed > .08 ? 1 : 0) - this.walk) * ease(8, dt); q.at('Idle', T % q.length('Idle')); if (this.walk > .01) q.mix('Walk', this.phase / WALK * .8 % q.length('Walk'), this.walk); if (this.run > .01) q.mix('Run', this.phase / RUN % q.length('Run'), this.run); const step = fast ? 1 : .42; if (this.speed > .1 && Math.floor(this.phase / step) !== Math.floor((this.phase - this.speed * dt) / step)) this.g.onSound(Math.floor(this.phase / step) & 1 ? 'claws' : 'paws', this.at.clone(), fast ? 1 : .6);
    if (this.dead) { const k = smooth(t / .55), r = this.roll * (.38 * pulse(t, 0, .8, .25) + .04 * k); /* the clip itself ends on the flank: the shot only throws it a little */ q.mix('Death', Math.min(LIE, .3 + t * 1.6), k); this.lean.setFromAxisAngle(_h.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), -r); for (const e of ['_l', '_r']) { B.bend('upperarm' + e, -.5 * k, 0, 0); B.bend('thigh' + e, -.4 * k, 0, 0); } B.bend('neck', .15 * k, 0, 0); for (let i = 1; i <= 3; i++) B.bend('tail_0' + i, this.loose.f.x * .5, this.loose.s.x * .6, 0); this.shaken('spine_02', 'head'); return; }
    if (this.lie > .001) { const k = smooth(this.lie); q.mix('Death', LIE, k); B.bend('neck', .1 * k, .35 * k, 0); const br = Math.sin(T * 2.03) * k; B.bend('spine_02', br * .025, 0, 0); if (B.has('bellows')) B.move('bellows', br * .008, 0, 0); }
    if (a === 'crouch') { // it shifts its weight from paw to paw like a cat before the jump
      const k = smooth(t / .3), w = pulse(t, .22, WARN - .08, .2), s = Math.sin(t * 13.5) * w; q.mix('Attack', curve(COIL, t, _k)[0], k); this.squat(.12 * w + .05 * s, .3 * k + .12 * smooth((t - .85) / .15)); B.bend('spine_01', 0, .05 * s, .05 * s); B.bend('neck', -.06 * k, -.05 * s, 0); B.bend('head', Math.sin(t * 40) * .02 * k, 0, -.05 * s);
    } else if (a === 'leap') { const u = Math.min(1, t / LEAP), l = Math.min(1, this.dash.length() / 3); q.mix('Attack', .34 + .24 * u, 1); this.hop = Math.sin(Math.PI * Math.min(1, u * 1.04)) * .34 * l; this.nose = (-.3 + .52 * smooth(u)) * l; }
    else if (a === 'land') { const k = smooth(t / .08) * (1 - smooth((t - .1) / .36)); q.mix('Attack', .58 + t, 1 - smooth(t / .55)); this.squat(.62 * k, .2 * k); this.nose = .16 * (1 - smooth(t / .3)); }
    else if (a === 'rise') { const k = pulse(t, .82, 1.3, .12); for (const [n, w] of [['spine_01', .06], ['spine_02', .1], ['neck', .12], ['head', .16]] as const) B.bend(n, 0, 0, Math.sin(t * 46) * w * k); }
    else if (a === 'skid') { const k = pulse(t, 0, 1, .2); q.mix('Death', .8, .8 * k); this.lean.setFromAxisAngle(_h.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), -(this.roll || 1) * .3 * k); } else if (a === 'trip') { const k = pulse(t, 0, 1.5, .25); q.mix('Death', .74, k); B.bend('head', -.4 * k, 0, 0); } else if (a === 'down') { const k = pulse(t, 0, 2.2, .4); q.mix('Death', LIE, k); this.lean.setFromAxisAngle(_h.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), -1.1 * k); }
    else if (a === 'deaf') { const k = pulse(t, 0, 2, .2); B.bend('neck', .25 * k, Math.sin(t * 17) * .35 * k, 0); B.bend('head', 0, Math.sin(t * 17 + .6) * .3 * k, 0); } else if (a === 'yelp') { const k = pulse(t, 0, 3, .3); B.bend('neck', .35 * k, 0, 0); }
    this.nosing += ((this.mood === 'searching' && !a ? 1 : 0) - this.nosing) * ease(4, dt); if (this.nosing > .01) { const k = this.nosing; B.bend('neck', (.4 + Math.sin(T * 1.9) * .12) * k, Math.sin(T * 1.3) * .3 * k, 0); B.bend('head', Math.sin(T * 11) * .03 * k * (this.pause > 0 ? 1 : .3), 0, 0); }
    if (this.limp) B.bend('spine_02', .06 * Math.sin(this.phase * 9), 0, .1); if (this.drag) { for (const e of ['_l', '_r']) { B.bend('thigh' + e, 1.15, 0, 0); B.bend('shin' + e, -.5, 0, 0); } B.bend('spine_01', -.3, 0, 0); B.bend('spine_02', .3, 0, 0); } this.gaze += ((this.fresh < 3 && this.mood === 'hunting' && !a ? Math.max(-.8, Math.min(.8, wrap(Math.atan2(this.last.x - this.at.x, this.last.z - this.at.z) - this.yaw))) : 0) - this.gaze) * ease(8, dt); B.bend('neck', 0, this.gaze * .5, 0); B.bend('head', 0, this.gaze * .4, 0); if (this.lie < .5) this.live(dt); this.shaken('spine_02', 'head'); void UP;
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _k: number[] = [];
